import { MANUALS_300, MANUALS_300_BY_ID } from '../config/manuals300.js';
import { DIVINE_MANUALS_50, DIVINE_MANUALS_BY_ID } from '../config/divineManuals50.js';
import {
  WORLD_MANUALS_300,
  WORLD_MANUALS_300_BY_ID,
  getAllWorldManuals,
  ensureLegacyWorldManualsTagged,
  WORLD_MANUAL_RARITIES,
} from '../data/worldManuals300.js';
import { normalizeManualRarity } from './manualDropPool.js';
import { WEAPON_TYPES, WEAPON_TYPE_META, getEquippedWeaponType } from '../config/items.js';
import { evaluateManualRisk, applyRootBoneInjury, hasRootBoneInjury, abolishSkillsAndRelearn } from './rootBoneSystem.js';
// Martial Arts Loadout System (Võ Học & Công Pháp — Upgrade 3 v1.8.6):
//   - System 1: Võ Học Bản Môn (Class-Exclusive) — STRICTLY locked to own class; ZERO cross-faction learning/casting!
//   - System 2: Công Pháp Giang Hồ (World Manuals: 300 New + Legacy 300 + 50 Divine) — ANY class can learn,
//               but active casting STRICTLY requires equipping the matching `weaponType`!
//   - Hard limit: MAX 15 Learned Skills (`P.learnedSkills`), 7 Active Combat Slots (`P.equippedSkills`).

import { FACTIONS, FACTION_BY_ID, getFactionByIndex } from '../config/factions.js';
import { audio } from '../core/audio.js';
import { openPage, getCharacterNavTabs, handleCharacterNavTab } from '../core/uiManager.js';

export const MAX_LEARNED_SKILLS = 15;
export const MAX_EQUIPPED_SLOTS = 7; // Slots 0..5 (1..6) + Slot 6 (7/Q Tuyệt Kỹ)
export const CROSS_FACTION_REFUND_GOLD = 150;

// Build flat catalog of all exclusive skills across all 23 factions
export const ALL_FACTION_SKILLS = (() => {
  const map = {};
  for (const f of FACTIONS) {
    for (const s of f.sk) map[s.id] = { ...s, factionId: s.factionId || f.id, manualCategory: 'faction' };
    for (const p of (f.passives || [])) map[p.id] = { ...p, factionId: p.factionId || f.id, manualCategory: 'faction' };
  }
  return map;
})();

/**
 * True ONLY for System 1 (Võ Học Bản Môn — strictly exclusive to its own Class/Faction).
 */
export function isFactionExclusiveSkill(skillDefOrId) {
  const def = typeof skillDefOrId === 'string' ? ALL_FACTION_SKILLS[skillDefOrId] : skillDefOrId;
  return !!(def && def.factionId && FACTION_BY_ID[def.factionId]);
}

/**
 * Check whether player P currently equips the exact `weaponType` required to cast `skillDef`.
 * - Võ Học Bản Môn (faction-exclusive): always ok for its own class.
 * - Công Pháp Giang Hồ (world manuals with `weaponType`): strictly requires matching equipped weapon!
 */
export function checkSkillWeaponRequirement(P, skillDef) {
  if (!skillDef || isFactionExclusiveSkill(skillDef) || !skillDef.weaponType) {
    return { ok: true, requiredType: null, requiredLabel: '', equippedType: getEquippedWeaponType(P), equippedLabel: '', reason: '' };
  }
  const reqType = skillDef.weaponType;
  const reqLabel = (WEAPON_TYPE_META[reqType] && WEAPON_TYPE_META[reqType].label) || skillDef.weaponLabel || reqType;
  const eqType = getEquippedWeaponType(P);
  const eqLabel = eqType && WEAPON_TYPE_META[eqType] ? WEAPON_TYPE_META[eqType].label : 'Chưa trang bị vũ khí';
  if (eqType === reqType) {
    return { ok: true, requiredType: reqType, requiredLabel: reqLabel, equippedType: eqType, equippedLabel: eqLabel, reason: '' };
  }
  return {
    ok: false,
    requiredType: reqType,
    requiredLabel: reqLabel,
    equippedType: eqType,
    equippedLabel: eqLabel,
    reason: `Công pháp [${skillDef.n}] chỉ có thể thi triển khi trang bị [${reqLabel}]!`,
  };
}

/**
 * Resolve a skill definition by ID (all 23 Faction exclusive skills + 300 New World Manuals + Legacy 300 + 50 Divine + Unique Manuals).
 */
export function resolveSkillDef(P, skillId) {
  if (!skillId) return null;
  ensureLegacyWorldManualsTagged();
  if (ALL_FACTION_SKILLS[skillId]) return ALL_FACTION_SKILLS[skillId];
  if (WORLD_MANUALS_300_BY_ID[skillId]) return WORLD_MANUALS_300_BY_ID[skillId];
  if (MANUALS_300_BY_ID[skillId]) return MANUALS_300_BY_ID[skillId];
  if (DIVINE_MANUALS_BY_ID[skillId]) return DIVINE_MANUALS_BY_ID[skillId];
  if (P && Array.isArray(P.uniqueManuals)) {
    const um = P.uniqueManuals.find((m) => m.id === skillId);
    if (um) {
      return {
        id: um.id,
        factionId: null,
        manualCategory: 'world',
        isWorldManual: true,
        weaponType: um.weaponType || 'sword',
        weaponLabel: (WEAPON_TYPE_META[um.weaponType || 'sword'] || {}).label || 'Kiếm',
        slotRole: 'ultimate',
        kind: 'active',
        icon: 'skicon_manual',
        n: um.name,
        c: 26,
        cd: um.cd || 5.0,
        t: um.type === 'heal' ? 'heal' : (um.type === 'proj' ? 'bolt' : 'aoe'),
        r: um.type === 'aoe' ? 210 : 140,
        d: um.dmgMult || 3.0,
        range: um.range || 420,
        aimType: um.type === 'heal' ? 'self_aoe' : (um.type === 'proj' ? 'line' : 'circle'),
        aoeRadius: 210,
        color: um.color || '#ffd740',
        rangeLabel: `Độc Quyền (${um.range || 420}px)`,
        desc: um.desc || 'Công Pháp Hiếm Độc Nhất từ Cao Nhân Ẩn Thế.',
        uniqueManual: true,
      };
    }
  }
  return null;
}

/**
 * Safe Save Migration: remove any legacy cross-faction exclusive skills from `P.learnedSkills` & `P.equippedSkills`,
 * refund Linh Thạch cleanly, and preserve all valid own-faction + World Manuals!
 */
export function sanitizeCrossFactionSkills(P, faction) {
  if (!P || !faction) return { removedCount: 0, removedNames: [], refundGold: 0 };
  const removedNames = [];
  if (Array.isArray(P.learnedSkills)) {
    P.learnedSkills = P.learnedSkills.filter((id) => {
      const def = resolveSkillDef(P, id);
      if (def && isFactionExclusiveSkill(def) && def.factionId !== faction.id) {
        removedNames.push(def.n || id);
        return false;
      }
      return true;
    });
  }
  if (Array.isArray(P.equippedSkills)) {
    for (let s = 0; s < P.equippedSkills.length; s++) {
      const id = P.equippedSkills[s];
      if (!id) continue;
      const def = resolveSkillDef(P, id);
      if (def && isFactionExclusiveSkill(def) && def.factionId !== faction.id) {
        P.equippedSkills[s] = null;
      }
    }
  }
  const removedCount = removedNames.length;
  const refundGold = removedCount * CROSS_FACTION_REFUND_GOLD;
  if (removedCount > 0) {
    P.gold = (P.gold || 0) + refundGold;
    P._crossFactionCleanupNotice = `🔒 Đã gỡ ${removedCount} võ học bản môn trái phái (${removedNames.slice(0, 3).join(', ')}) và hoàn trả +${refundGold.toLocaleString('vi-VN')} Linh Thạch!`;
  }
  return { removedCount, removedNames, refundGold };
}

/**
 * Ensure player has valid `learnedSkills` (<=15), `equippedSkills` (7 slots), and `cd` (7 slots).
 * 100% backwards-compatible with v16..v20 saves + strips legacy cross-faction skills safely!
 */
export function ensureSkillLoadout(P, faction) {
  if (!P) return;
  const f = faction || FACTIONS[0];
  if (!Array.isArray(P.ownedManuals)) P.ownedManuals = [];
  if (!Array.isArray(P.cd) || P.cd.length < MAX_EQUIPPED_SLOTS) {
    const oldCd = Array.isArray(P.cd) ? P.cd : [];
    P.cd = Array.from({ length: MAX_EQUIPPED_SLOTS }, (_, i) => oldCd[i] || 0);
  }
  if (!Array.isArray(P.rings) || P.rings.length < MAX_EQUIPPED_SLOTS) {
    const oldR = Array.isArray(P.rings) ? P.rings : [];
    P.rings = Array.from({ length: MAX_EQUIPPED_SLOTS }, (_, i) => (oldR[i] !== undefined ? oldR[i] : null));
  }

  if (Array.isArray(P.learnedSkills) && P.learnedSkills.length > 0 && faction) {
    sanitizeCrossFactionSkills(P, f);
  }

  if (!Array.isArray(P.learnedSkills) || P.learnedSkills.length === 0) {
    P.learnedSkills = [];
    for (const sk of f.sk) {
      if (P.learnedSkills.length < MAX_LEARNED_SKILLS) P.learnedSkills.push(sk.id);
    }
    for (const pas of (f.passives || [])) {
      if (P.learnedSkills.length < MAX_LEARNED_SKILLS) P.learnedSkills.push(pas.id);
    }
  }
  if (P.learnedSkills.length > MAX_LEARNED_SKILLS) {
    P.learnedSkills.length = MAX_LEARNED_SKILLS;
  }

  if (!Array.isArray(P.equippedSkills) || P.equippedSkills.length < MAX_EQUIPPED_SLOTS) {
    P.equippedSkills = Array.from({ length: MAX_EQUIPPED_SLOTS }, (_, idx) => {
      if (idx < f.sk.length && P.learnedSkills.includes(f.sk[idx].id)) return f.sk[idx].id;
      return null;
    });
  }
  if (Array.isArray(P.uniqueManuals) && P.uniqueManuals.length > 0) {
    const firstUm = P.uniqueManuals[0];
    if (!P.learnedSkills.includes(firstUm.id) && P.learnedSkills.length < MAX_LEARNED_SKILLS) {
      P.learnedSkills.push(firstUm.id);
    }
    if (!P.equippedSkills[6] && P.learnedSkills.includes(firstUm.id)) {
      P.equippedSkills[6] = firstUm.id;
    }
  }
}

export function getEquippedSkill(P, faction, slotIdx) {
  if (!P || slotIdx < 0 || slotIdx >= MAX_EQUIPPED_SLOTS) return null;
  ensureSkillLoadout(P, faction);
  const id = P.equippedSkills[slotIdx];
  return id ? resolveSkillDef(P, id) : null;
}

/**
 * Learn a new skill (Active or Passive).
 * HARD LAW: Strictly rejects cross-faction Võ Học Bản Môn! Allows all World Manuals (Công Pháp Giang Hồ) for any class!
 */
export function learnSkill(P, skillId, faction = null, opts = {}) {
  if (!P || !skillId) return { ok: false, error: 'Kỹ năng không hợp lệ.' };
  ensureSkillLoadout(P, faction);
  const def = resolveSkillDef(P, skillId);
  if (!def) return { ok: false, error: 'Không tìm thấy công pháp này.' };

  // HARD LAW 1: Zero cross-faction learning of Võ Học Bản Môn!
  if (isFactionExclusiveSkill(def) && faction && def.factionId !== faction.id) {
    const ownerFac = FACTION_BY_ID[def.factionId];
    return {
      ok: false,
      code: 'CROSS_FACTION_FORBIDDEN',
      error: `Tuyệt đối cấm học chéo! [${def.n}] là Võ Học Bản Môn độc quyền của phái [${ownerFac ? ownerFac.n : def.factionId}].`,
    };
  }

  if (P.learnedSkills.includes(skillId)) {
    return { ok: false, error: `Bạn đã học [${def.n}] rồi.` };
  }
  if (P.learnedSkills.length >= MAX_LEARNED_SKILLS) {
    return {
      ok: false,
      atCap: true,
      count: P.learnedSkills.length,
      max: MAX_LEARNED_SKILLS,
      error: `Đã đạt giới hạn tối đa ${MAX_LEARNED_SKILLS}/${MAX_LEARNED_SKILLS} kỹ năng trong người! Hãy quên bớt kỹ năng cũ trước khi học thêm.`,
    };
  }
  const risk = (def.element || def.alignment || def.bodyHarm) ? evaluateManualRisk(P, faction, def) : { risky: false, reasons: [] };
  if (risk.risky && !opts.forceConfirm) {
    return {
      ok: false,
      needsRiskConfirm: true,
      risk,
      skill: def,
      error: risk.warningText,
    };
  }
  P.learnedSkills.push(skillId);
  let injuredNow = false;
  if (risk.risky) {
    applyRootBoneInjury(P, risk.reasons);
    injuredNow = true;
  }
  return { ok: true, skill: def, count: P.learnedSkills.length, max: MAX_LEARNED_SKILLS, injuredNow, risk };
}

export function forgetSkill(P, skillId, faction = null) {
  if (!P || !skillId) return { ok: false, error: 'Kỹ năng không hợp lệ.' };
  ensureSkillLoadout(P, faction);
  const idx = P.learnedSkills.indexOf(skillId);
  if (idx < 0) return { ok: false, error: 'Bạn chưa học kỹ năng này.' };
  P.learnedSkills.splice(idx, 1);
  for (let s = 0; s < MAX_EQUIPPED_SLOTS; s++) {
    if (P.equippedSkills[s] === skillId) P.equippedSkills[s] = null;
  }
  return { ok: true, count: P.learnedSkills.length, max: MAX_LEARNED_SKILLS };
}

export function equipSkillToSlot(P, skillId, slotIdx, faction = null) {
  if (!P || slotIdx < 0 || slotIdx >= MAX_EQUIPPED_SLOTS) return { ok: false, error: 'Ô trang bị không hợp lệ (1–7).' };
  ensureSkillLoadout(P, faction);
  const def = resolveSkillDef(P, skillId);
  if (def && isFactionExclusiveSkill(def) && faction && def.factionId !== faction.id) {
    return { ok: false, code: 'CROSS_FACTION_FORBIDDEN', error: 'Không thể trang bị Võ Học Bản Môn của phái khác!' };
  }
  if (!P.learnedSkills.includes(skillId)) {
    return { ok: false, error: 'Bạn phải học kỹ năng này vào kho 15 kỹ năng trước khi trang bị!' };
  }
  if (!def || def.kind === 'passive') {
    return { ok: false, error: 'Kỹ năng Bị Động tự kích hoạt trong người, không cần trang bị ra thanh chiến đấu.' };
  }
  const prevSlot = P.equippedSkills.indexOf(skillId);
  const displaced = P.equippedSkills[slotIdx];
  P.equippedSkills[slotIdx] = skillId;
  if (prevSlot >= 0 && prevSlot !== slotIdx) {
    P.equippedSkills[prevSlot] = displaced || null;
  }
  return { ok: true, slotIdx, skill: def };
}

export function unequipSkillSlot(P, slotIdx, faction = null) {
  if (!P || slotIdx < 0 || slotIdx >= MAX_EQUIPPED_SLOTS) return { ok: false, error: 'Ô không hợp lệ.' };
  ensureSkillLoadout(P, faction);
  P.equippedSkills[slotIdx] = null;
  return { ok: true, slotIdx };
}

/**
 * Sum all passive stat bonuses from Passive skills AND New World Manuals (`passiveBonus`) in `P.learnedSkills`.
 */
export function getPassiveStatBonuses(P) {
  const sum = { atk: 0, skillAtk: 0, def: 0, hp: 0, mp: 0, guard: 0, crit: 0, spd: 0, sources: [] };
  if (!P || !Array.isArray(P.learnedSkills)) return sum;
  for (const id of P.learnedSkills) {
    const def = resolveSkillDef(P, id);
    if (!def) continue;
    const b = def.kind === 'passive' ? (def.bonuses || def.stats) : def.passiveBonus;
    if (!b) continue;
    sum.atk += b.atk || 0;
    sum.skillAtk += b.skillAtk || 0;
    sum.def += b.def || 0;
    sum.hp += b.hp || 0;
    sum.mp += b.mp || 0;
    sum.guard += b.guard || 0;
    sum.crit += b.crit || 0;
    sum.spd += b.spd || 0;
    sum.sources.push({ name: def.n, desc: def.desc });
  }
  return sum;
}

/**
 * Open the Võ Học & Công Pháp UI Modal (Key `K` or Top Toolbar `🥋`) — Cream-Gold WCAG AAA:
 *   - Tab 1 (`loadout`): ⛩️ Võ Học Bản Môn (Độc quyền phái + 7 Ô chiến đấu có hiển thị khóa vũ khí)
 *   - Tab 2 (`world`):   📜 Công Pháp Giang Hồ (Mọi phái học được — lọc Phẩm Chất, Vũ Khí, & Vũ khí đang cầm)
 *   - Tab 3 (`factions`):🏛️ Thư Viện 23 Phái (Xem tham khảo; CẤM học chéo võ học bản môn phái khác)
 */
export function openMartialArtsModal(G) {
  if (!G || !G.P) return;
  const P = G.P;
  ensureSkillLoadout(P, G.sp);
  let activeMode = 'loadout'; // 'loadout' | 'world' | 'factions'
  let browseFactionIdx = G.soulIdx || 0;
  let selectedSkillId = P.equippedSkills.find(Boolean) || P.learnedSkills[0] || null;
  let worldRarityFilter = 'all'; // 'all' | 'common' | 'rare' | 'high' | 'epic' | 'divine'
  let worldWeaponFilter = 'all'; // 'all' | WEAPON_TYPES
  let worldOnlyMatchWeapon = false;
  let worldScope = 'owned'; // 'owned' | 'catalog'
  let feedbackHtml = P._crossFactionCleanupNotice || '';
  if (P._crossFactionCleanupNotice) delete P._crossFactionCleanupNotice;
  let pendingRiskSkillId = null;
  let confirmAbolish = false;

  const renderWeaponPill = (skillDef) => {
    if (!skillDef || !skillDef.weaponType) return '';
    const wChk = checkSkillWeaponRequirement(P, skillDef);
    const bg = wChk.ok ? '#E3F6EA' : '#FDE8E8';
    const fg = wChk.ok ? '#146630' : '#A31616';
    const bd = wChk.ok ? '#146630' : '#A31616';
    return `<span style="display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:800;background:${bg};color:${fg};border:1px solid ${bd}">${wChk.ok ? '✓' : '🔒'} ${wChk.requiredLabel}</span>`;
  };

  const renderRarityPill = (skillDef) => {
    if (!skillDef || !skillDef.isWorldManual) return '';
    const rk = normalizeManualRarity(skillDef);
    const rm = WORLD_MANUAL_RARITIES[rk] || WORLD_MANUAL_RARITIES.common;
    return `<span style="display:inline-flex;align-items:center;padding:1px 6px;border-radius:4px;font-size:10.5px;font-weight:800;background:${rm.bg};color:${rm.color};border:1px solid ${rm.color}">${rm.label}</span>`;
  };

  const render = () => {
    ensureSkillLoadout(P, G.sp);
    const learnedDefs = P.learnedSkills.map((id) => resolveSkillDef(P, id)).filter(Boolean);
    const activeLearned = learnedDefs.filter((s) => s.kind !== 'passive');
    const passiveLearned = learnedDefs.filter((s) => s.kind === 'passive');
    const passBonuses = getPassiveStatBonuses(P);
    const injured = hasRootBoneInjury(P);
    const curFac = getFactionByIndex(G.soulIdx || 0);
    const eqWType = getEquippedWeaponType(P);
    const eqWLabel = eqWType && WEAPON_TYPE_META[eqWType] ? WEAPON_TYPE_META[eqWType].label : 'Chưa trang bị vũ khí';
    const selDef = selectedSkillId ? resolveSkillDef(P, selectedSkillId) : (learnedDefs[0] || null);
    const ownedManualIds = Array.isArray(P.ownedManuals) ? P.ownedManuals : [];
    const unlearnedManuals = ownedManualIds
      .filter((id) => !P.learnedSkills.includes(id))
      .map((id) => resolveSkillDef(P, id))
      .filter(Boolean);

    const subtabBar = `
      <div class="ui-subtabs">
        <button type="button" class="ui-subtab ${activeMode === 'loadout' ? 'active' : ''}" data-mamode="loadout">⛩️ Võ Học Bản Môn</button>
        <button type="button" class="ui-subtab ${activeMode === 'world' ? 'active' : ''}" data-mamode="world">📜 Công Pháp Giang Hồ (${getAllWorldManuals().length})</button>
        <button type="button" class="ui-subtab ${activeMode === 'factions' ? 'active' : ''}" data-mamode="factions">🏛️ 23 Phái</button>
      </div>
    `;

    let bodyHtml = '';
    if (activeMode === 'loadout') {
      const slotCards = P.equippedSkills.map((sid, idx) => {
        const sk = sid ? resolveSkillDef(P, sid) : null;
        const wChk = sk ? checkSkillWeaponRequirement(P, sk) : { ok: true };
        const keyLbl = idx === 6 ? '7 / Q' : `${idx + 1}`;
        return `<div class="ui-ma-slot-card ${sk ? '' : 'empty'}" data-sel-skill="${sk ? sk.id : ''}" style="${sk && !wChk.ok ? 'border-color:#A31616;background:#FDF2F2' : ''}">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
            <span class="ui-kbd" style="min-width:40px;text-align:center">${keyLbl}</span>
            ${sk
              ? `<img src="assets/sprites/${sk.icon || 'skicon_slash'}.png" style="width:28px;height:28px;image-rendering:pixelated;flex-shrink:0">
                 <div style="min-width:0">
                   <div style="font-size:12.5px;font-weight:700;color:#1D1409;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sk.n} ${!wChk.ok ? `<span style="color:#A31616">🔒(${wChk.requiredLabel})</span>` : ''}</div>
                   <div style="font-size:10.5px;color:#4D391F">MP ${sk.c || 0} · CD ${sk.cd || 0}s</div>
                 </div>`
              : `<span style="font-size:11.5px;color:#4D391F">${idx === 6 ? 'Ô Tuyệt Kỹ (Trống)' : 'Ô Trống'}</span>`}
          </div>
          ${sk ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec ma-unequip" data-slot="${idx}">Tháo</button>` : ''}
        </div>`;
      }).join('');

      const activeRows = activeLearned.map((sk) => {
        const curSlot = P.equippedSkills.indexOf(sk.id);
        const f = FACTION_BY_ID[sk.factionId];
        const isSel = selDef && selDef.id === sk.id;
        const slotBtns = [0, 1, 2, 3, 4, 5, 6].map((sIdx) => {
          const isHere = curSlot === sIdx;
          return `<button type="button" class="ui-btn ui-btn-xs ma-equip ${isHere ? 'ui-btn-gold' : 'ui-btn-sec'}" data-id="${sk.id}" data-slot="${sIdx}">${sIdx === 6 ? '7/Q' : sIdx + 1}</button>`;
        }).join('');
        return `<div class="ui-ma-skill-row ${isSel ? 'selected' : ''}" data-sel-skill="${sk.id}">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
            <img src="assets/sprites/${sk.icon || 'skicon_slash'}.png" style="width:30px;height:30px;image-rendering:pixelated;flex-shrink:0">
            <div style="min-width:0">
              <div style="font-size:12.5px;font-weight:700;color:#3B1E06;display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                <span>${sk.n}</span>
                ${f ? `<small style="color:#4D391F">(Bản Môn: ${f.n})</small>` : `${renderRarityPill(sk)} ${renderWeaponPill(sk)}`}
              </div>
              <div style="font-size:11px;color:#4D391F">MP ${sk.c || 0} · CD ${sk.cd || 0}s · ${sk.rangeLabel || `Tầm ${sk.range || sk.r || 180}px`}</div>
            </div>
          </div>
          <div style="display:flex;gap:3px;align-items:center;flex-wrap:wrap;flex-shrink:0">
            ${slotBtns}
            <button type="button" class="ui-btn ui-btn-xs ui-btn-danger ma-forget" data-id="${sk.id}">Quên</button>
          </div>
        </div>`;
      }).join('');

      const passiveRows = passiveLearned.length
        ? passiveLearned.map((p) => {
            const f = FACTION_BY_ID[p.factionId];
            const isSel = selDef && selDef.id === p.id;
            return `<div class="ui-ma-skill-row ${isSel ? 'selected' : ''}" data-sel-skill="${p.id}">
              <div style="min-width:0;flex:1;font-size:12px">
                <b style="color:#146630">✦ ${p.n}</b> <small style="color:#4D391F">(${f ? f.n : 'Công Pháp Giang Hồ'})</small>
                <div style="font-size:11px;color:#4D391F;margin-top:2px">${p.desc || ''}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-danger ma-forget" data-id="${p.id}">Quên</button>
            </div>`;
          }).join('')
        : '<div style="font-size:12px;color:#4D391F;padding:6px">Chưa học kỹ năng Bị Động nào.</div>';

      const detailHtml = selDef ? (() => {
        const f = FACTION_BY_ID[selDef.factionId];
        const wChk = checkSkillWeaponRequirement(P, selDef);
        const risk = (selDef.element || selDef.alignment || selDef.bodyHarm)
          ? evaluateManualRisk(P, G.sp, selDef)
          : { risky: false, reasons: [] };
        return `<div style="display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:4px;background:#FFFDF4;border:1px solid #C29F52">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="assets/sprites/${selDef.icon || 'skicon_slash'}.png" style="width:44px;height:44px;image-rendering:pixelated;border-radius:4px;border:1.5px solid #9E7B34;background:#EBD99E;padding:4px">
            <div style="min-width:0">
              <div style="font-size:14px;font-weight:800;color:#3B1E06">${selDef.n}</div>
              <div style="font-size:11.5px;color:#104B8C;display:flex;gap:5px;flex-wrap:wrap;margin-top:2px">
                <span>${f ? `⛩️ Độc Quyền ${f.n}` : '📜 Công Pháp Giang Hồ'}</span>
                ${renderRarityPill(selDef)}
                ${renderWeaponPill(selDef)}
              </div>
            </div>
          </div>
          <div style="font-size:12px;color:#1D1409;line-height:1.45">${selDef.desc || 'Tuyệt học thượng cổ.'}</div>
          ${!wChk.ok ? `<div style="padding:6px 8px;border-radius:4px;background:#FDE8E8;border:1px solid #A31616;font-size:11.5px;color:#A31616;font-weight:700">🔒 ${wChk.reason} (Đang cầm: ${wChk.equippedLabel})</div>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;font-size:11.5px;color:#4D391F">
            <div>Hệ: <b style="color:#1D1409">${selDef.element || (f && f.element) || 'Vô hệ'}</b></div>
            <div>Hồi chiêu: <b style="color:#1D1409">${selDef.cd || 0}s</b></div>
            <div>Nội năng: <b style="color:#1D1409">${selDef.c || 0} MP</b></div>
            <div>Sát thương: <b style="color:#1D1409">×${selDef.d || 1}</b></div>
            <div>Định vị: <b style="color:#1D1409">${selDef.aimType || 'Trực tiếp'}</b></div>
            <div>Tầm chiêu: <b style="color:#1D1409">${selDef.range || selDef.r || 180}px</b></div>
          </div>
          ${risk.risky ? `<div style="padding:6px 8px;border-radius:3px;background:#FDE8E8;border:1px solid #A31616;font-size:11.5px;color:#A31616">⚠️ Xung khắc / Tà Công: ${risk.warningText || 'Có nguy cơ tổn thương Căn Cốt!'}</div>` : ''}
        </div>`;
      })() : '<div style="font-size:12px;color:#4D391F">Chọn một kỹ năng để xem chi tiết.</div>';

      const unlearnedHtml = unlearnedManuals.length
        ? unlearnedManuals.slice(0, 30).map((m) => `
            <div class="ui-city-item" data-sel-skill="${m.id}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:${m.isDivine || m.rarity === 'divine' ? '#A31616' : '#104B8C'};font-size:12px;display:flex;gap:4px;flex-wrap:wrap;align-items:center">
                  <span>${m.isDivine || m.rarity === 'divine' ? '🌟' : '📜'} ${m.n}</span>
                  ${renderWeaponPill(m)}
                </div>
                <div class="ui-city-sub">${m.element || 'Linh khí'} · ${m.kind === 'passive' ? 'Bị Động' : `CD ${m.cd || 0}s`}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-jade ma-learn" data-id="${m.id}">+ Học</button>
            </div>`).join('')
        : '<div style="font-size:12px;color:#4D391F;padding:6px">Chưa có bí kíp chưa học. Săn Quái Tinh Anh, Boss, Bí Cảnh, Nhiệm Vụ để nhặt 300+ Công Pháp Giang Hồ!</div>';

      bodyHtml = `
        <div class="ui-cols-3">
          <section class="ui-panel">
            <div class="ui-panel-title">
              <span>⚔️ 7 Ô Chiến Đấu (${curFac.n})</span>
            </div>
            <div class="ui-scroll">
              <div style="display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:4px;background:#FFFDF4;border:1px solid #C29F52;margin-bottom:8px">
                <img src="assets/sprites/${curFac.emblem}.png" style="width:32px;height:32px;image-rendering:pixelated;padding:2px;border-radius:3px;background:#3A2D1D;border:1px solid #B0883B">
                <div style="min-width:0">
                  <div style="font-size:13px;font-weight:800;color:#3B1E06">${curFac.n} (Võ Học Độc Quyền)</div>
                  <div style="font-size:11px;color:#875000;font-weight:700">Vũ khí đang cầm: ${eqWLabel}</div>
                </div>
              </div>
              ${slotCards}
              <div style="margin-top:10px;padding:9px;border-radius:4px;background:${injured ? '#FCE8E6' : '#E6F5EA'};border:1px solid ${injured ? '#A31616' : '#146630'};color:${injured ? '#A31616' : '#146630'};font-size:11.5px;line-height:1.4">
                ${injured
                  ? `<b>⚠️ Đang Thương Tổn Căn Cốt!</b> Dùng Đan Sử Thi/Thần để chữa lành, hoặc Phế Bỏ Công Pháp Học Lại (tụt 1 đại cảnh giới).`
                  : `<b>✦ Căn Cốt An Toàn:</b> Võ Học Bản Môn khóa chặt theo phái · Công Pháp Giang Hồ mở cho mọi phái.`}
                <div style="margin-top:7px">
                  ${confirmAbolish
                    ? `<div style="display:flex;gap:6px;flex-wrap:wrap">
                         <button type="button" class="ui-btn ui-btn-xs ui-btn-danger" id="maConfirmAbolish">Xác nhận Phế Công (Tụt 1 Đại Cảnh Giới)</button>
                         <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="maCancelAbolish">Hủy</button>
                       </div>`
                    : `<button type="button" class="ui-btn ui-btn-xs ui-btn-danger" id="maAskAbolish">⚠️ Phế Bỏ Công Pháp Học Lại</button>`}
                </div>
              </div>
            </div>
          </section>

          <section class="ui-panel">
            <div class="ui-panel-title">
              <span>📘 Kỹ Năng Đã Học (${P.learnedSkills.length}/${MAX_LEARNED_SKILLS})</span>
              ${subtabBar}
            </div>
            ${feedbackHtml ? `<div style="background:#FFFDF4;border-left:3px solid #A88032;padding:7px 10px;border-radius:3px;font-size:12px;color:#1D1409">${feedbackHtml}</div>` : ''}
            ${pendingRiskSkillId ? `<div style="background:#FDE8E8;border:1px solid #A31616;padding:8px 10px;border-radius:3px;font-size:12px;color:#1D1409">
              <b>⚠️ Xác nhận cưỡng ép tu luyện?</b> Công pháp này xung khắc Căn Cốt và sẽ gây <b>Thương Tổn Căn Cốt</b>!
              <div style="display:flex;gap:6px;margin-top:6px">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-danger" id="maForceLearnRisk" data-id="${pendingRiskSkillId}">Vẫn Cưỡng Ép Học</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="maCancelRisk">Hủy bỏ</button>
              </div>
            </div>` : ''}
            <div class="ui-scroll">
              <div style="font-size:12px;font-weight:800;color:#104B8C;margin-bottom:5px">Kỹ Năng Chủ Động (${activeLearned.length}) — Bấm 1..6 hoặc 7/Q để gắn lên thanh chiêu</div>
              ${activeRows || '<div style="font-size:12px;color:#4D391F">Trống</div>'}
              <div style="font-size:12px;font-weight:800;color:#146630;margin:10px 0 5px">🪷 Bị Động & Cộng Hưởng (${passiveLearned.length}) · Công +${passBonuses.atk}, Nội +${passBonuses.skillAtk}, Thủ +${passBonuses.def}, HP +${passBonuses.hp}</div>
              ${passiveRows}
            </div>
          </section>

          <section class="ui-panel">
            <div class="ui-panel-title">✨ Chi Tiết & Kho Bí Kíp (${unlearnedManuals.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:10px">
              ${detailHtml}
              <div>
                <div style="font-size:12px;font-weight:800;color:#875000;margin-bottom:6px">📜 Bí Kíp Giang Hồ Đã Nhặt (${unlearnedManuals.length})</div>
                ${unlearnedHtml}
              </div>
            </div>
          </section>
        </div>
      `;
    } else if (activeMode === 'world') {
      // Dedicated World Manuals Browser (300 New + Legacy 350) with Rarity + Weapon + Equipped-Only Filters!
      const ownedSet = new Set([...ownedManualIds, ...P.learnedSkills]);
      const baseList = worldScope === 'owned'
        ? getAllWorldManuals().filter((m) => ownedSet.has(m.id))
        : WORLD_MANUALS_300;
      const filtered = baseList.filter((m) => {
        if (worldRarityFilter !== 'all' && normalizeManualRarity(m) !== worldRarityFilter) return false;
        if (worldWeaponFilter !== 'all' && m.weaponType !== worldWeaponFilter) return false;
        if (worldOnlyMatchWeapon && (!eqWType || m.weaponType !== eqWType)) return false;
        return true;
      });

      const rarityBtns = [
        ['all', 'Tất cả'],
        ['common', 'Thường (59%)'],
        ['rare', 'Hiếm (15%)'],
        ['high', 'Cao (13%)'],
        ['epic', 'Sử Thi (8%)'],
        ['divine', 'Thần (5%)'],
      ].map(([k, lbl]) =>
        `<button type="button" class="ui-btn ui-btn-xs ${worldRarityFilter === k ? 'ui-btn-gold' : 'ui-btn-sec'}" data-wr="${k}">${lbl}</button>`
      ).join('');

      const weaponBtns = [
        ['all', 'Mọi Vũ Khí'],
        ...WEAPON_TYPES.map((wt) => [wt, WEAPON_TYPE_META[wt].label]),
      ].map(([k, lbl]) =>
        `<button type="button" class="ui-btn ui-btn-xs ${worldWeaponFilter === k ? 'ui-btn-jade' : 'ui-btn-sec'}" data-ww="${k}">${lbl}</button>`
      ).join('');

      const listHtml = filtered.length
        ? filtered.slice(0, 80).map((m) => {
            const learned = P.learnedSkills.includes(m.id);
            const owned = ownedSet.has(m.id);
            const wChk = checkSkillWeaponRequirement(P, m);
            return `<div class="ui-ma-skill-row" style="align-items:flex-start">
              <img src="assets/sprites/${m.icon || 'manual_001'}.png" style="width:34px;height:34px;image-rendering:pixelated;border-radius:4px;background:#EBD99E;border:1px solid #9E7B34;flex-shrink:0">
              <div style="min-width:0;flex:1">
                <div style="font-size:12.5px;font-weight:800;color:#3B1E06;display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                  <span>${m.n}</span>
                  ${renderRarityPill(m)}
                  ${renderWeaponPill(m)}
                </div>
                <div style="font-size:11.5px;color:#1D1409;margin-top:2px">${m.desc || m.description || ''}</div>
                ${!wChk.ok ? `<div style="font-size:10.5px;color:#A31616;font-weight:700;margin-top:2px">⚠️ Đang cầm [${wChk.equippedLabel}] — cần đổi sang [${wChk.requiredLabel}] mới thi triển được chiêu!</div>` : ''}
              </div>
              <div style="flex-shrink:0">
                ${learned
                  ? '<span style="font-size:11px;font-weight:800;color:#146630">✓ Đã học</span>'
                  : owned
                    ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade ma-learn" data-id="${m.id}">+ Học</button>`
                    : '<span style="font-size:10.5px;color:#4D391F;font-weight:700">Rơi toàn bản đồ</span>'}
              </div>
            </div>`;
          }).join('')
        : `<div class="ui-inspector-empty">Không có công pháp nào khớp bộ lọc hiện tại${worldScope === 'owned' ? ' (chuyển sang "Bách Khoa 300 Bộ Mới" để xem toàn bộ danh mục)' : ''}.</div>`;

      bodyHtml = `
        <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;gap:8px">
          <div class="ui-panel-title" style="flex-wrap:wrap;gap:6px">
            <span>📜 Công Pháp Giang Hồ (Mọi Phái Học Được · Khóa Theo Vũ Khí)</span>
            ${subtabBar}
          </div>
          ${feedbackHtml ? `<div style="background:#FFFDF4;border-left:3px solid #A88032;padding:6px 10px;border-radius:3px;font-size:12px;color:#1D1409">${feedbackHtml}</div>` : ''}
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 8px;border-radius:6px;background:#FFFDF4;border:1px solid #C29F52">
            <button type="button" class="ui-btn ui-btn-xs ${worldScope === 'owned' ? 'ui-btn-gold' : 'ui-btn-sec'}" data-wscope="owned">🎒 Đã Sở Hữu (${ownedSet.size})</button>
            <button type="button" class="ui-btn ui-btn-xs ${worldScope === 'catalog' ? 'ui-btn-gold' : 'ui-btn-sec'}" data-wscope="catalog">📚 Bách Khoa 300 Bộ Mới (300)</button>
            <button type="button" class="ui-btn ui-btn-xs ${worldOnlyMatchWeapon ? 'ui-btn-jade' : 'ui-btn-sec'}" id="maOnlyMatchWpnBtn">⚔️ Chỉ hiện dùng được với [${eqWLabel}]</button>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">
            <span style="font-size:11px;font-weight:800;color:#3B1E06">Phẩm:</span>${rarityBtns}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center">
            <span style="font-size:11px;font-weight:800;color:#3B1E06">Vũ khí:</span>${weaponBtns}
          </div>
          <div class="ui-scroll" style="flex:1">${listHtml}</div>
        </section>
      `;
    } else {
      // Read-only Encyclopedia of 23 Factions — STRICTLY NO CROSS-FACTION LEARNING!
      const f = getFactionByIndex(browseFactionIdx);
      const isOwnFaction = browseFactionIdx === (G.soulIdx || 0);
      const factionGrid = FACTIONS.map((fac, idx) => `
        <button type="button" class="ui-btn ui-btn-sm ma-pick-fac ${idx === browseFactionIdx ? 'ui-btn-gold' : 'ui-btn-sec'}" data-idx="${idx}" style="justify-content:flex-start;max-width:none;width:100%">
          <img src="assets/sprites/${fac.emblem}.png" style="width:18px;height:18px;image-rendering:pixelated">
          <span style="overflow:hidden;text-overflow:ellipsis">${idx + 1}. ${fac.n}</span>
        </button>
      `).join('');

      const fSkills = [...f.sk, ...(f.passives || [])].map((sk) => {
        const owned = P.learnedSkills.includes(sk.id);
        return `<div class="ui-ma-skill-row">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
            <img src="assets/sprites/${sk.icon || 'skicon_slash'}.png" style="width:28px;height:28px;image-rendering:pixelated;flex-shrink:0">
            <div style="min-width:0">
              <div style="font-size:12.5px;font-weight:700;color:${sk.kind === 'passive' ? '#146630' : '#3B1E06'}">${sk.kind === 'passive' ? '[Bị Động]' : '[Chủ Động]'} ${sk.n}</div>
              <div style="font-size:11px;color:#4D391F">${sk.desc}</div>
            </div>
          </div>
          ${owned
            ? '<span style="font-size:11.5px;color:#146630;font-weight:800;white-space:nowrap">✓ Đã học</span>'
            : isOwnFaction
              ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade ma-learn" data-id="${sk.id}">+ Học Bản Môn</button>`
              : `<span style="font-size:11px;color:#A31616;font-weight:800;white-space:nowrap;padding:3px 7px;border-radius:4px;background:#FDE8E8;border:1px solid #A31616">🔒 Độc Quyền ${f.n}</span>`}
        </div>`;
      }).join('');

      bodyHtml = `
        <div class="ui-cols-2-left">
          <section class="ui-panel">
            <div class="ui-panel-title">
              <span>🏛️ 23 Môn Phái (Khóa Học Chéo)</span>
              ${subtabBar}
            </div>
            <div class="ui-scroll">
              <div class="ui-ma-faction-grid">${factionGrid}</div>
            </div>
          </section>

          <section class="ui-panel">
            <div class="ui-panel-title">
              <span style="color:#3B1E06">${f.n} (${f.element})</span>
              ${!isOwnFaction
                ? '<span style="font-size:11.5px;color:#A31616;font-weight:800">🔒 Võ Học Bản Môn — Cấm Học Chéo Phái</span>'
                : '<span style="font-size:12px;color:#146630;font-weight:800">★ Phái Hiện Tại Của Bạn</span>'}
            </div>
            ${feedbackHtml ? `<div style="background:#FFFDF4;border-left:3px solid #875000;padding:7px 10px;border-radius:3px;font-size:12px;color:#1D1409">${feedbackHtml}</div>` : ''}
            <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:4px;background:#FFFDF4;border:1px solid #C29F52">
              <img src="assets/sprites/${f.emblem}.png" style="width:42px;height:42px;image-rendering:pixelated;padding:2px;border-radius:3px;background:#3A2D1D;border:1px solid #B0883B">
              <div style="font-size:12px;color:#1D1409;line-height:1.45">${f.d}</div>
            </div>
            <div class="ui-scroll">${fSkills}</div>
          </section>
        </div>
      `;
    }

    openPage(G, {
      id: 'martialArts',
      icon: '🥋',
      title: 'Võ Học Bản Môn & Công Pháp Giang Hồ',
      subtitle: `Đã học ${P.learnedSkills.length}/${MAX_LEARNED_SKILLS} kỹ năng · Phái: ${curFac.n} · Vũ khí: ${eqWLabel}`,
      theme: 'ink',
      tabs: getCharacterNavTabs(P),
      activeTab: 'martialArts',
      onTab: (tabId) => {
        if (tabId === 'martialArts') return;
        handleCharacterNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint"><b>1–6</b> Kỹ năng chính · <b>7 / Q</b> Tuyệt Kỹ · <b>K</b> Võ Học · Công Pháp Giang Hồ cần cầm đúng Vũ Khí</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      reopen: () => openMartialArtsModal(G),
      onMount: (pageEl) => {
        pageEl.querySelectorAll('[data-mamode]').forEach((b) => {
          b.onclick = () => { audio.playUI(); activeMode = b.dataset.mamode; feedbackHtml = ''; pendingRiskSkillId = null; render(); };
        });
        pageEl.querySelectorAll('[data-wr]').forEach((b) => {
          b.onclick = () => { audio.playUI(); worldRarityFilter = b.dataset.wr; render(); };
        });
        pageEl.querySelectorAll('[data-ww]').forEach((b) => {
          b.onclick = () => { audio.playUI(); worldWeaponFilter = b.dataset.ww; render(); };
        });
        pageEl.querySelectorAll('[data-wscope]').forEach((b) => {
          b.onclick = () => { audio.playUI(); worldScope = b.dataset.wscope; render(); };
        });
        const matchBtn = pageEl.querySelector('#maOnlyMatchWpnBtn');
        if (matchBtn) matchBtn.onclick = () => { audio.playUI(); worldOnlyMatchWeapon = !worldOnlyMatchWeapon; render(); };

        pageEl.querySelectorAll('[data-sel-skill]').forEach((row) => {
          row.onclick = (ev) => {
            if (ev.target.closest('button')) return;
            const id = row.dataset.selSkill;
            if (id) { selectedSkillId = id; render(); }
          };
        });
        pageEl.querySelectorAll('.ma-equip').forEach((b) => {
          b.onclick = () => {
            audio.playUI();
            const r = equipSkillToSlot(P, b.dataset.id, +b.dataset.slot, G.sp);
            feedbackHtml = r.ok ? `✓ Đã gắn <b>${r.skill.n}</b> vào Ô ${+b.dataset.slot === 6 ? '7/Q' : +b.dataset.slot + 1}.` : `⚠️ ${r.error}`;
            if (G.refreshSkillButtons) G.refreshSkillButtons();
            (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            render();
          };
        });
        pageEl.querySelectorAll('.ma-unequip').forEach((b) => {
          b.onclick = () => {
            audio.playUI();
            unequipSkillSlot(P, +b.dataset.slot, G.sp);
            feedbackHtml = `Đã tháo kỹ năng khỏi Ô ${+b.dataset.slot === 6 ? '7/Q' : +b.dataset.slot + 1}.`;
            if (G.refreshSkillButtons) G.refreshSkillButtons();
            (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            render();
          };
        });
        pageEl.querySelectorAll('.ma-forget').forEach((b) => {
          b.onclick = () => {
            audio.playUI();
            const r = forgetSkill(P, b.dataset.id, G.sp);
            feedbackHtml = r.ok ? `Đã quên kỹ năng (${r.count}/${r.max}).` : `⚠️ ${r.error}`;
            G.recalc?.();
            if (G.refreshSkillButtons) G.refreshSkillButtons();
            (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            render();
          };
        });
        pageEl.querySelectorAll('.ma-pick-fac').forEach((b) => {
          b.onclick = () => { audio.playUI(); browseFactionIdx = +b.dataset.idx; feedbackHtml = ''; render(); };
        });
        pageEl.querySelectorAll('.ma-learn').forEach((b) => {
          b.onclick = () => {
            audio.playUI();
            const r = learnSkill(P, b.dataset.id, G.sp);
            if (r.needsRiskConfirm) {
              pendingRiskSkillId = b.dataset.id;
              feedbackHtml = `<span style="color:#A31616">⚠️ ${r.error}</span>`;
            } else {
              pendingRiskSkillId = null;
              feedbackHtml = r.ok
                ? `<span style="color:#146630">✓ Đã lĩnh hội <b>${r.skill.n}</b> (${r.count}/${r.max})!</span>`
                : `<span style="color:#A31616">⚠️ ${r.error}</span>`;
              G.recalc?.();
              if (G.refreshSkillButtons) G.refreshSkillButtons();
              (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            }
            render();
          };
        });
        const forceBtn = pageEl.querySelector('#maForceLearnRisk');
        if (forceBtn) {
          forceBtn.onclick = () => {
            audio.playUI();
            const r = learnSkill(P, forceBtn.dataset.id, G.sp, { forceConfirm: true });
            pendingRiskSkillId = null;
            feedbackHtml = r.ok
              ? `<span style="color:#A31616">⚠️ Đã cưỡng ép lĩnh hội <b>${r.skill.n}</b>! Căn Cốt đã bị thương tổn.</span>`
              : `<span style="color:#A31616">⚠️ ${r.error}</span>`;
            G.recalc?.();
            if (G.refreshSkillButtons) G.refreshSkillButtons();
            (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            render();
          };
        }
        const cancelRisk = pageEl.querySelector('#maCancelRisk');
        if (cancelRisk) cancelRisk.onclick = () => { audio.playUI(); pendingRiskSkillId = null; render(); };

        const askAb = pageEl.querySelector('#maAskAbolish');
        if (askAb) askAb.onclick = () => { audio.playUI(); confirmAbolish = true; render(); };
        const canAb = pageEl.querySelector('#maCancelAbolish');
        if (canAb) canAb.onclick = () => { audio.playUI(); confirmAbolish = false; render(); };
        const confAb = pageEl.querySelector('#maConfirmAbolish');
        if (confAb) {
          confAb.onclick = () => {
            audio.playUI();
            const res = abolishSkillsAndRelearn(G, G.recalc);
            confirmAbolish = false;
            feedbackHtml = res && res.ok
              ? `<span style="color:#875000">✦ ${res.msg || 'Đã phế bỏ công pháp học lại & thanh tẩy Căn Cốt!'}</span>`
              : `<span style="color:#A31616">⚠️ ${(res && res.error) || 'Không thể phế công lúc này.'}</span>`;
            if (G.refreshSkillButtons) G.refreshSkillButtons();
            (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            render();
          };
        }
      },
    });
  };

  render();
}
