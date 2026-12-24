import { MANUALS_300, MANUALS_300_BY_ID } from '../config/manuals300.js';
import { DIVINE_MANUALS_50, DIVINE_MANUALS_BY_ID } from '../config/divineManuals50.js';
import { evaluateManualRisk, applyRootBoneInjury, hasRootBoneInjury, abolishSkillsAndRelearn } from './rootBoneSystem.js';
// Martial Arts Loadout System (Võ Học / Công Pháp):
// - Hard limit: MAX 15 Learned Skills in character (`P.learnedSkills` — Active + Passive combined)
// - Active Combat Bar: 6 Main Active Slots (keys 1..6) + 1 Extra Ultimate/Unique Slot (key 7 / Q) = 7 Slots (`P.equippedSkills`)
// - Passive skills inside the 15 learned skills automatically grant real stat bonuses!

import { FACTIONS, FACTION_BY_ID, getFactionByIndex } from '../config/factions.js';
import { audio } from '../core/audio.js';
import { openPage, getCharacterNavTabs, handleCharacterNavTab } from '../core/uiManager.js';

export const MAX_LEARNED_SKILLS = 15;
export const MAX_EQUIPPED_SLOTS = 7; // Slots 0..5 (1..6) + Slot 6 (7/Q Tuyệt Kỹ)

// Build flat catalog of all skills across all 23 factions for fast lookup
export const ALL_FACTION_SKILLS = (() => {
  const map = {};
  for (const f of FACTIONS) {
    for (const s of f.sk) map[s.id] = s;
    for (const p of (f.passives || [])) map[p.id] = p;
  }
  return map;
})();

/**
 * Resolve a skill definition by ID (supports all 23 Faction skills + Stage 1 Unique Manuals).
 */
export function resolveSkillDef(P, skillId) {
  if (!skillId) return null;
  if (ALL_FACTION_SKILLS[skillId]) return ALL_FACTION_SKILLS[skillId];
  if (MANUALS_300_BY_ID[skillId]) return MANUALS_300_BY_ID[skillId];
  if (DIVINE_MANUALS_BY_ID[skillId]) return DIVINE_MANUALS_BY_ID[skillId];
  if (P && Array.isArray(P.uniqueManuals)) {
    const um = P.uniqueManuals.find((m) => m.id === skillId);
    if (um) {
      return {
        id: um.id,
        factionId: 'unique_manual',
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
 * Ensure player has valid `learnedSkills` (<=15), `equippedSkills` (7 slots), and `cd` (7 slots).
 * 100% backwards-compatible with v16 and older saves!
 */
export function ensureSkillLoadout(P, faction) {
  if (!P) return;
  const f = faction || FACTIONS[0];
  if (!Array.isArray(P.cd) || P.cd.length < MAX_EQUIPPED_SLOTS) {
    const oldCd = Array.isArray(P.cd) ? P.cd : [];
    P.cd = Array.from({ length: MAX_EQUIPPED_SLOTS }, (_, i) => oldCd[i] || 0);
  }
  if (!Array.isArray(P.rings) || P.rings.length < MAX_EQUIPPED_SLOTS) {
    const oldR = Array.isArray(P.rings) ? P.rings : [];
    P.rings = Array.from({ length: MAX_EQUIPPED_SLOTS }, (_, i) => (oldR[i] !== undefined ? oldR[i] : null));
  }

  if (!Array.isArray(P.learnedSkills) || P.learnedSkills.length === 0) {
    P.learnedSkills = [];
    // Seed with the character's 6 Faction Active Skills + 2 Faction Passive Skills (8/15)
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
  // Auto-sync any Stage 1 Unique Manual into learnedSkills (if room) & Slot 7 (if empty)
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
 * Learn a new skill (Active or Passive). Enforces strict 15/15 maximum!
 */
export function learnSkill(P, skillId, faction = null, opts = {}) {
  if (!P || !skillId) return { ok: false, error: 'Kỹ năng không hợp lệ.' };
  ensureSkillLoadout(P, faction);
  const def = resolveSkillDef(P, skillId);
  if (!def) return { ok: false, error: 'Không tìm thấy công pháp này.' };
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
  // Check Root Bone Injury risk (element conflict, forbidden art, or >=4 chaotic elements)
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

/**
 * Forget a learned skill to free up a slot in the 15-skill pool.
 */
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

/**
 * Equip a learned ACTIVE skill into combat bar slot 0..6 (keys 1..6 & 7/Q).
 */
export function equipSkillToSlot(P, skillId, slotIdx, faction = null) {
  if (!P || slotIdx < 0 || slotIdx >= MAX_EQUIPPED_SLOTS) return { ok: false, error: 'Ô trang bị không hợp lệ (1–7).' };
  ensureSkillLoadout(P, faction);
  if (!P.learnedSkills.includes(skillId)) {
    return { ok: false, error: 'Bạn phải học kỹ năng này vào kho 15 kỹ năng trước khi trang bị!' };
  }
  const def = resolveSkillDef(P, skillId);
  if (!def || def.kind === 'passive') {
    return { ok: false, error: 'Kỹ năng Bị Động tự kích hoạt trong người, không cần trang bị ra thanh chiến đấu.' };
  }
  // If already in another slot, swap cleanly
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
 * Sum all passive stat bonuses from Passive skills inside `P.learnedSkills`.
 */
export function getPassiveStatBonuses(P) {
  const sum = { atk: 0, skillAtk: 0, def: 0, hp: 0, mp: 0, guard: 0, crit: 0, spd: 0, sources: [] };
  if (!P || !Array.isArray(P.learnedSkills)) return sum;
  for (const id of P.learnedSkills) {
    const def = resolveSkillDef(P, id);
    if (!def || def.kind !== 'passive') continue;
    const b = def.bonuses || def.stats;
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
 * Open the Võ Học / Công Pháp UI Modal (Key `K` or Top Toolbar `🥋`).
 * - Tab 1: Kho 15 Kỹ Năng & Trang Bị 7 Ô Chiến Đấu
 * - Tab 2: 23 Phái & Kiêm Tu / Bái Sư Học Thêm Công Pháp
 */
export function openMartialArtsModal(G) {
  if (!G || !G.P) return;
  const P = G.P;
  ensureSkillLoadout(P, G.sp);
  let activeMode = 'loadout'; // 'loadout' | 'factions'
  let browseFactionIdx = G.soulIdx || 0;
  let selectedSkillId = P.equippedSkills.find(Boolean) || P.learnedSkills[0] || null;
  let feedbackHtml = '';
  let pendingRiskSkillId = null;
  let confirmAbolish = false;

  const render = () => {
    ensureSkillLoadout(P, G.sp);
    const learnedDefs = P.learnedSkills.map((id) => resolveSkillDef(P, id)).filter(Boolean);
    const activeLearned = learnedDefs.filter((s) => s.kind !== 'passive');
    const passiveLearned = learnedDefs.filter((s) => s.kind === 'passive');
    const passBonuses = getPassiveStatBonuses(P);
    const injured = hasRootBoneInjury(P);
    const curFac = getFactionByIndex(G.soulIdx || 0);
    const selDef = selectedSkillId ? resolveSkillDef(P, selectedSkillId) : (learnedDefs[0] || null);
    const ownedManualIds = Array.isArray(P.ownedManuals) ? P.ownedManuals : [];
    const unlearnedManuals = ownedManualIds
      .filter((id) => !P.learnedSkills.includes(id))
      .map((id) => resolveSkillDef(P, id))
      .filter(Boolean);

    let bodyHtml = '';
    if (activeMode === 'loadout') {
      const slotCards = P.equippedSkills.map((sid, idx) => {
        const sk = sid ? resolveSkillDef(P, sid) : null;
        const keyLbl = idx === 6 ? '7 / Q' : `${idx + 1}`;
        return `<div class="ui-ma-slot-card ${sk ? '' : 'empty'}" data-sel-skill="${sk ? sk.id : ''}">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1">
            <span class="ui-kbd" style="min-width:40px;text-align:center">${keyLbl}</span>
            ${sk
              ? `<img src="assets/sprites/${sk.icon || 'skicon_slash'}.png" style="width:28px;height:28px;image-rendering:pixelated;flex-shrink:0">
                 <div style="min-width:0">
                   <div style="font-size:12.5px;font-weight:700;color:#1F1912;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sk.n}</div>
                   <div style="font-size:10.5px;color:#524331">MP ${sk.c || 0} · CD ${sk.cd || 0}s</div>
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
              <div style="font-size:12.5px;font-weight:700;color:#3B1E06">${sk.n} <small style="color:#4D391F">(${f ? f.n : (sk.rarity || 'Công Pháp')})</small></div>
              <div style="font-size:11px;color:#524331">MP ${sk.c || 0} · CD ${sk.cd || 0}s · ${sk.rangeLabel || `Tầm ${sk.range || sk.r || 180}px`}</div>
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
                <b style="color:#1E6B3A">✦ ${p.n}</b> <small style="color:#524331">(${f ? f.n : 'Bị Động'})</small>
                <div style="font-size:11px;color:#524331;margin-top:2px">${p.desc || ''}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-danger ma-forget" data-id="${p.id}">Quên</button>
            </div>`;
          }).join('')
        : '<div style="font-size:12px;color:#4D391F;padding:6px">Chưa học kỹ năng Bị Động nào.</div>';

      const detailHtml = selDef ? (() => {
        const f = FACTION_BY_ID[selDef.factionId];
        const risk = (selDef.element || selDef.alignment || selDef.bodyHarm)
          ? evaluateManualRisk(P, G.sp, selDef)
          : { risky: false, reasons: [] };
        return `<div style="display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:4px;background:var(--popup-card,#FFFDF4);border:1px solid var(--popup-border,#C29F52)">
          <div style="display:flex;align-items:center;gap:10px">
            <img src="assets/sprites/${selDef.icon || 'skicon_slash'}.png" style="width:44px;height:44px;image-rendering:pixelated;border-radius:4px;border:1.5px solid var(--popup-slot-border,#9E7B34);background:var(--popup-slot-bg,#EBD99E);filter:drop-shadow(0 1px 1px rgba(30,18,5,0.55));padding:4px">
            <div style="min-width:0">
              <div style="font-size:14px;font-weight:800;color:#3B1E06">${selDef.n}</div>
              <div style="font-size:11.5px;color:#104B8C">${selDef.kind === 'passive' ? '🪷 Bị Động' : '⚔️ Chủ Động'} · ${f ? f.n : 'Công Pháp Rải Rác / Thần Thánh'}</div>
            </div>
          </div>
          <div style="font-size:12px;color:#1F1912;line-height:1.45">${selDef.desc || 'Tuyệt học thượng cổ.'}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;font-size:11.5px;color:#524331">
            <div>Hệ: <b>${selDef.element || (f && f.element) || 'Vô hệ'}</b></div>
            <div>Hồi chiêu: <b>${selDef.cd || 0}s</b></div>
            <div>Nội năng: <b>${selDef.c || 0} MP</b></div>
            <div>Sát thương: <b>×${selDef.d || 1}</b></div>
            <div>Định vị: <b>${selDef.aimType || 'Trực tiếp'}</b></div>
            <div>Tầm chiêu: <b>${selDef.range || selDef.r || 180}px</b></div>
          </div>
          ${risk.risky ? `<div style="padding:6px 8px;border-radius:3px;background:#F3E7C9;border:1px solid #ef5350;font-size:11.5px;color:#A8201A">⚠️ Xung khắc / Tà Công: ${risk.warningText || 'Có nguy cơ tổn thương Căn Cốt!'}</div>` : ''}
        </div>`;
      })() : '<div style="font-size:12px;color:#524331">Chọn một kỹ năng để xem chi tiết.</div>';

      const unlearnedHtml = unlearnedManuals.length
        ? unlearnedManuals.slice(0, 40).map((m) => `
            <div class="ui-city-item" data-sel-skill="${m.id}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:${m.isDivine ? '#A31616' : '#104B8C'};font-size:12px">${m.isDivine ? '🌟 ' : '📜 '}${m.n}</div>
                <div class="ui-city-sub">${m.element || 'Linh khí'} · ${m.kind === 'passive' ? 'Bị Động' : `CD ${m.cd || 0}s`}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-jade ma-learn" data-id="${m.id}">+ Học</button>
            </div>`).join('')
        : '<div style="font-size:12px;color:#4D391F;padding:6px">Chưa có bí kíp chưa học trong kho (săn Boss, Phó Bản, Nhiệm Vụ để nhặt 350 Công Pháp).</div>';

      bodyHtml = `
        <div class="ui-cols-3">
          <section class="ui-panel">
            <div class="ui-panel-title">
              <span>⚔️ 7 Ô Chiến Đấu (${curFac.n})</span>
            </div>
            <div class="ui-scroll">
              <div style="display:flex;align-items:center;gap:8px;padding:7px 9px;border-radius:4px;background:var(--popup-card,#FFFDF4);border:1px solid var(--popup-border,#C29F52);margin-bottom:8px">
                <img src="assets/sprites/${curFac.emblem}.png" style="width:32px;height:32px;image-rendering:pixelated;padding:2px;border-radius:3px;background:#3A2D1D;border:1px solid #B0883B">
                <div style="min-width:0">
                  <div style="font-size:13px;font-weight:800;color:#3B1E06">${curFac.n}</div>
                  <div style="font-size:11px;color:#875000;font-weight:700">Hệ: ${curFac.element} · Phái #${(G.soulIdx || 0) + 1}/23</div>
                </div>
              </div>
              ${slotCards}
              <div style="margin-top:10px;padding:9px;border-radius:4px;background:${injured ? '#FCE8E6' : '#E6F5EA'};border:1px solid ${injured ? '#A31616' : '#146630'};color:${injured ? '#A31616' : '#146630'};font-size:11.5px;line-height:1.4">
                ${injured
                  ? `<b>⚠️ Đang Thương Tổn Căn Cốt!</b> Dùng Đan Sử Thi/Thần để chữa lành, hoặc Phế Bỏ Công Pháp Học Lại (tụt 1 đại cảnh giới).`
                  : `<b>✦ Căn Cốt An Toàn:</b> Chưa bị xung khắc công pháp.`}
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
              <div class="ui-subtabs">
                <button type="button" class="ui-subtab active" data-mamode="loadout">⚔️ 7 Ô &amp; 15 Kỹ Năng</button>
                <button type="button" class="ui-subtab" data-mamode="factions">🏛️ 23 Phái &amp; Kiêm Tu</button>
              </div>
            </div>
            ${feedbackHtml ? `<div style="background:#F3E7C9;border-left:3px solid #ffd54f;padding:7px 10px;border-radius:3px;font-size:12px;color:#1F1912">${feedbackHtml}</div>` : ''}
            ${pendingRiskSkillId ? `<div style="background:#F3E7C9;border:1px solid #ef5350;padding:8px 10px;border-radius:3px;font-size:12px">
              <b>⚠️ Xác nhận cưỡng ép tu luyện?</b> Công pháp này xung khắc Căn Cốt và sẽ gây <b>Thương Tổn Căn Cốt</b>!
              <div style="display:flex;gap:6px;margin-top:6px">
                <button type="button" class="ui-btn ui-btn-xs ui-btn-danger" id="maForceLearnRisk" data-id="${pendingRiskSkillId}">Vẫn Cưỡng Ép Học</button>
                <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="maCancelRisk">Hủy bỏ</button>
              </div>
            </div>` : ''}
            <div class="ui-scroll">
              <div style="font-size:12px;font-weight:800;color:#1B5599;margin-bottom:5px">Kỹ Năng Chủ Động (${activeLearned.length}) — Bấm số 1..6 hoặc 7/Q để gắn lên thanh chiêu</div>
              ${activeRows || '<div style="font-size:12px;color:#4D391F">Trống</div>'}
              <div style="font-size:12px;font-weight:800;color:#1E6B3A;margin:10px 0 5px">🪷 Kỹ Năng Bị Động (${passiveLearned.length}) · Tổng: Công +${passBonuses.atk}, Nội +${passBonuses.skillAtk}, Thủ +${passBonuses.def}, HP +${passBonuses.hp}</div>
              ${passiveRows}
            </div>
          </section>

          <section class="ui-panel">
            <div class="ui-panel-title">✨ Chi Tiết Chiêu &amp; Kho Bí Kíp (${unlearnedManuals.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:10px">
              ${detailHtml}
              <div>
                <div style="font-size:12px;font-weight:800;color:#9A6300;margin-bottom:6px">📜 Bí Kíp Đã Nhặt Chưa Học (${unlearnedManuals.length})</div>
                ${unlearnedHtml}
              </div>
            </div>
          </section>
        </div>
      `;
    } else {
      const f = getFactionByIndex(browseFactionIdx);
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
              <div style="font-size:11px;color:#524331">${sk.desc}</div>
            </div>
          </div>
          ${owned
            ? '<span style="font-size:11.5px;color:#1E6B3A;font-weight:700;white-space:nowrap">✓ Đã học</span>'
            : `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade ma-learn" data-id="${sk.id}">+ Học</button>`}
        </div>`;
      }).join('');

      bodyHtml = `
        <div class="ui-cols-2-left">
          <section class="ui-panel">
            <div class="ui-panel-title">
              <span>🏛️ Danh Sách 23 Phái</span>
              <div class="ui-subtabs">
                <button type="button" class="ui-subtab" data-mamode="loadout">⚔️ 7 Ô</button>
                <button type="button" class="ui-subtab active" data-mamode="factions">🏛️ 23 Phái</button>
              </div>
            </div>
            <div class="ui-scroll">
              <div class="ui-ma-faction-grid">${factionGrid}</div>
            </div>
          </section>

          <section class="ui-panel">
            <div class="ui-panel-title">
              <span style="color:#3B1E06">${f.n} (${f.element})</span>
              ${browseFactionIdx !== G.soulIdx
                ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" id="maSwitchFacBtn">⛩️ Chuyển Phái Chính</button>`
                : '<span style="font-size:12px;color:#875000">★ Phái Hiện Tại</span>'}
            </div>
            ${feedbackHtml ? `<div style="background:#FFFDF4;border-left:3px solid #875000;padding:7px 10px;border-radius:3px;font-size:12px;color:#1D1409">${feedbackHtml}</div>` : ''}
            <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:4px;background:var(--popup-card,#FFFDF4);border:1px solid var(--popup-border,#C29F52)">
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
      title: 'Võ Học & Công Pháp (23 Phái)',
      subtitle: `Đã học ${P.learnedSkills.length}/${MAX_LEARNED_SKILLS} kỹ năng · Trang bị 6 Ô Chính + Ô 7 Tuyệt Kỹ (7/Q)`,
      theme: 'ink',
      tabs: getCharacterNavTabs(P),
      activeTab: 'martialArts',
      onTab: (tabId) => {
        if (tabId === 'martialArts') return;
        handleCharacterNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint"><b>1–6</b> Kỹ năng chính · <b>7 / Q</b> Tuyệt Kỹ · <b>K</b> Võ Học · <b>ESC</b> Đóng</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      reopen: () => openMartialArtsModal(G),
      onMount: (pageEl) => {
        pageEl.querySelectorAll('[data-mamode]').forEach((b) => {
          b.onclick = () => { audio.playUI(); activeMode = b.dataset.mamode; feedbackHtml = ''; pendingRiskSkillId = null; render(); };
        });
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
              feedbackHtml = `<span style="color:#A8201A">⚠️ ${r.error}</span>`;
            } else {
              pendingRiskSkillId = null;
              feedbackHtml = r.ok
                ? `<span style="color:#1E6B3A">✓ Đã lĩnh hội <b>${r.skill.n}</b> (${r.count}/${r.max})!</span>`
                : `<span style="color:#A8201A">⚠️ ${r.error}</span>`;
              G.recalc?.();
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
              ? `<span style="color:#A8201A">⚠️ Đã cưỡng ép lĩnh hội <b>${r.skill.n}</b>! Căn Cốt đã bị thương tổn.</span>`
              : `<span style="color:#A8201A">⚠️ ${r.error}</span>`;
            G.recalc?.();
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
              ? `<span style="color:#9A6300">✦ ${res.msg || 'Đã phế bỏ công pháp học lại & thanh tẩy Căn Cốt!'}</span>`
              : `<span style="color:#A8201A">⚠️ ${(res && res.error) || 'Không thể phế công lúc này.'}</span>`;
            if (G.refreshSkillButtons) G.refreshSkillButtons();
            (G.scheduleDebouncedSave ? G.scheduleDebouncedSave('skill_change', 2000) : G.autoSave?.());
            render();
          };
        }

        const swBtn = pageEl.querySelector('#maSwitchFacBtn');
        if (swBtn) {
          swBtn.onclick = () => {
            audio.playLevelUp?.();
            G.soulIdx = browseFactionIdx;
            G.sp = getFactionByIndex(browseFactionIdx);
            feedbackHtml = `<span style="color:#9A6300">⛩️ Đã chính thức chuyển phái sang <b>${G.sp.n}</b>! Vũ khí & phong cách chiến đấu đã cập nhật.</span>`;
            G.recalc?.();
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
