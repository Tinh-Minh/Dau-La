import { openPage, showToast } from '../core/uiManager.js';
import { MANUALS_300_BY_ID } from '../config/manuals300.js';
import { DIVINE_MANUALS_BY_ID, isDivineManual, DIVINE_TEACH_BLOCK_MSG } from '../config/divineManuals50.js';
import { SOULS } from '../config/souls.js';
import { FACTIONS, FACTION_BY_ID } from '../config/factions.js';
import { resolveSkillDef } from './skillLoadout.js';
import { buildSkillCastEvent, playSkillVfx, preloadSkillVfxForClass } from '../render/skillVfxEngine.js';
import { resolveNonClassVfxRecipe, preloadNonClassVfxForSkill } from '../render/skillVfxNonClass.js';
import { broadcastSkillVfx } from '../services/realtimeMultiplayer.js';
import { audio } from '../core/audio.js';

export const SECRET_MANUALS = [
  { id: 'man_sword_qi', name: 'Thanh Vân Kiếm Khí', type: 'proj', dmgMult: 1.85, range: 340, color: '#80deea', cd: 3.2, source: 'Tâm pháp cơ bản Tông Chủ' },
  { id: 'man_flame_palm', name: 'Phần Thiên Hỏa Chưởng', type: 'aoe', dmgMult: 2.25, range: 170, color: '#ff7043', cd: 4.8, source: 'Bí Kíp Hỏa Nham / Luyện Đan' },
  { id: 'man_thunder_drop', name: 'Cửu Tiêu Lôi Đình', type: 'aoe', dmgMult: 2.75, range: 210, color: '#b388ff', cd: 6.0, source: 'Bí Kíp Lôi Vực Cổ Điện' },
  { id: 'man_jade_heal', name: 'Xuân Phong Dưỡng Nguyên', type: 'heal', dmgMult: 1.2, range: 160, color: '#69f0ae', cd: 8.5, source: 'Y Thuật Đan Đường' },
  { id: 'man_immortal_slash', name: 'Thái Sơ Tiên Trảm', type: 'proj', dmgMult: 3.1, range: 420, color: '#ffd54f', cd: 5.5, source: 'Truyền Thừa Thánh Thiên Giới' },
];

export const MASTERY_TIERS = [
  { min: 0, label: 'Sơ Nhập', mult: 1.0, color: '#3B3328' },
  { min: 100, label: 'Tiểu Thành', mult: 1.18, color: '#146630' },
  { min: 300, label: 'Đại Thành', mult: 1.38, color: '#104B8C' },
  { min: 600, label: 'Viên Mãn', mult: 1.65, color: '#875000' },
];

export function getMasteryTier(xp = 0) {
  let out = MASTERY_TIERS[0];
  for (const t of MASTERY_TIERS) {
    if (xp >= t.min) out = t;
  }
  return out;
}

export function getMaxSkillsForQuality(qualityId = 'mortal') {
  if (qualityId === 'saint' || qualityId === 'heaven') return 4;
  if (qualityId === 'earth' || qualityId === 'spirit') return 3;
  return 2;
}

const SECRET_MANUAL_MECHANICS = {
  man_sword_qi: 'line_pierce',
  man_flame_palm: 'aoe_detonate_burst',
  man_thunder_drop: 'multi_wave_or_execute',
  man_jade_heal: 'heal',
  man_immortal_slash: 'line_pierce',
};

function mapFallbackMechanicForTaughtSkill(skillDef) {
  if (!skillDef) return 'cone_slash';
  if (skillDef.mechanicType || skillDef.mechanic) return String(skillDef.mechanicType || skillDef.mechanic);
  if (SECRET_MANUAL_MECHANICS[skillDef.id]) return SECRET_MANUAL_MECHANICS[skillDef.id];
  const t = String(skillDef.type || skillDef.t || 'aoe').toLowerCase();
  if (t === 'heal' || t === 'buff') return 'heal';
  if (t === 'dash') return 'blink_backstab';
  if (t === 'proj' || t === 'bolt' || t === 'line') return 'line_pierce';
  return 'aoe_detonate_burst';
}

/**
 * Resolve complete VFX metadata for any skill taught to a Disciple / Adult Child
 * (supports BOTH new imparted skills AND legacy saves missing `vfxRecipeId` / `factionId`!).
 */
export function resolveTaughtSkillVfxMeta(skill) {
  if (!skill) return null;
  let canonical = null;
  let factionObj = null;
  let slotIndex = Number.isInteger(skill.slotIndex) ? skill.slotIndex : null;

  // 1. Direct lookup by canonical `skillId` / `factionSkillId` / `id`
  const directKey = skill.skillId || skill.factionSkillId || skill.id;
  if (directKey) {
    canonical = resolveSkillDef(null, directKey);
    if (canonical && canonical.factionId && FACTION_BY_ID[canonical.factionId]) {
      factionObj = FACTION_BY_ID[canonical.factionId];
      if (slotIndex == null && Array.isArray(factionObj.sk)) {
        const idx = factionObj.sk.findIndex((s) => s.id === canonical.id);
        if (idx >= 0) slotIndex = idx;
      }
    }
  }

  // 2. Parse legacy imparted ID format `soul_<factionId>_<idx>`
  if (!canonical && typeof skill.id === 'string') {
    const m = /^soul_([a-z0-9_]+)_(\d+)$/i.exec(skill.id);
    if (m) {
      const f = FACTION_BY_ID[m[1]];
      const idx = Number(m[2]);
      if (f && Array.isArray(f.sk) && f.sk[idx]) {
        factionObj = f;
        canonical = f.sk[idx];
        slotIndex = idx;
      }
    }
  }

  // 3. Fallback lookup by skill name across all 23 Factions (heals legacy saves!)
  if (!canonical && skill.name) {
    const targetName = String(skill.name).trim().toLowerCase();
    for (const f of FACTIONS) {
      if (!Array.isArray(f.sk)) continue;
      const idx = f.sk.findIndex((s) => String(s.n || '').trim().toLowerCase() === targetName);
      if (idx >= 0) {
        factionObj = f;
        canonical = f.sk[idx];
        slotIndex = idx;
        break;
      }
    }
  }

  const factionId = skill.factionId || canonical?.factionId || factionObj?.id || null;
  const nonClassRecipe = (!skill.vfxRecipeId && !canonical?.vfxRecipeId)
    ? resolveNonClassVfxRecipe(MANUALS_300_BY_ID[skill.id] || DIVINE_MANUALS_BY_ID[skill.id] || skill)
    : null;
  const vfxRecipeId = skill.vfxRecipeId || canonical?.vfxRecipeId || nonClassRecipe || null;
  const mechanicType = skill.mechanicType || canonical?.mechanic || mapFallbackMechanicForTaughtSkill(canonical || skill);
  const elemColor = skill.elemColor || skill.color || canonical?.color || factionObj?.c || '#ffd54f';
  const elemColor2 = skill.elemColor2 || canonical?.color2 || factionObj?.c2 || '#ffffff';
  const range = Math.max(80, Math.min(720, Math.round(Number(skill.range ?? canonical?.range ?? canonical?.r) || 220)));
  const radius = Math.max(48, Math.min(340, Math.round(Number(skill.radius ?? canonical?.aoeRadius ?? canonical?.r) || 140)));

  return {
    skillId: canonical?.id || skill.skillId || skill.id,
    factionId,
    slotIndex,
    vfxRecipeId,
    mechanicType,
    elemColor,
    elemColor2,
    glyph: skill.glyph || canonical?.glyph || factionObj?.glyph || '道',
    range,
    radius,
    width: Math.max(24, Math.min(240, Math.round(Number(skill.width ?? canonical?.width) || 64))),
    coneAngle: Math.max(30, Math.min(360, Math.round(Number(skill.coneAngle ?? canonical?.coneAngle ?? canonical?.coneDeg) || 105))),
    fanCount: Math.max(1, Math.min(12, Math.round(Number(skill.fanCount ?? canonical?.fanCount) || 5))),
    waveCount: Math.max(0, Math.min(8, Math.round(Number(skill.waveCount ?? canonical?.waveCount) || (skill.id === 'man_thunder_drop' ? 3 : 0)))),
    waveSpan: Math.max(0, Math.min(440, Math.round(Number(skill.waveSpan ?? canonical?.waveSpan) || (skill.id === 'man_thunder_drop' ? 220 : 0)))),
    waveRadius: Math.max(0, Math.min(200, Math.round(Number(skill.waveRadius ?? canonical?.waveRadius) || 95))),
    durationMs: Math.max(300, Math.min(8000, Math.round(Number(skill.durationMs ?? (canonical?.duration ? canonical.duration * 1000 : 560)) || 560))),
  };
}

/**
 * Automatically hydrate & preload VFX metadata for legacy Companion / Disciple / Child saves.
 */
export function hydrateCompanionLearnedSkills(unit) {
  if (!unit || !Array.isArray(unit.learnedSkills)) return;
  for (const sk of unit.learnedSkills) {
    if (!sk) continue;
    const meta = resolveTaughtSkillVfxMeta(sk);
    if (!meta) continue;
    if (!sk.skillId && meta.skillId) sk.skillId = meta.skillId;
    if (!sk.factionId && meta.factionId) sk.factionId = meta.factionId;
    if (sk.slotIndex == null && meta.slotIndex != null) sk.slotIndex = meta.slotIndex;
    if (!sk.vfxRecipeId && meta.vfxRecipeId) sk.vfxRecipeId = meta.vfxRecipeId;
    if (!sk.mechanicType && meta.mechanicType) sk.mechanicType = meta.mechanicType;
    if (!sk.elemColor2 && meta.elemColor2) sk.elemColor2 = meta.elemColor2;
    if (meta.factionId) preloadSkillVfxForClass(meta.factionId);
    if (meta.vfxRecipeId && String(meta.vfxRecipeId).startsWith('nc_')) preloadNonClassVfxForSkill(meta.vfxRecipeId);
  }
}

export function getPlayerTeachableSkills(G) {
  const soul = SOULS[G.soulIdx || 0] || SOULS[0];
  const out = [];
  if (soul && Array.isArray(soul.sk)) {
    soul.sk.forEach((s, idx) => {
      out.push({
        id: `soul_${soul.id}_${idx}`,
        skillId: s.id,
        factionId: soul.id,
        slotIndex: idx,
        vfxRecipeId: s.vfxRecipeId || null,
        mechanicType: s.mechanic || (s.t === 'heal' ? 'heal' : (s.t === 'proj' ? 'line_pierce' : 'aoe_detonate_burst')),
        name: s.n,
        type: s.t === 'heal' ? 'heal' : (s.t === 'proj' || s.t === 'bolt' ? 'proj' : 'aoe'),
        dmgMult: Math.max(1.2, s.d || 1.8),
        range: s.range || s.r || 180,
        radius: s.aoeRadius || s.r || 140,
        width: s.width || 64,
        coneAngle: s.coneAngle || 105,
        color: s.color || soul.c || '#ffd54f',
        elemColor2: s.color2 || soul.c2 || '#ffffff',
        glyph: s.glyph || soul.glyph || '道',
        cd: Math.max(2.5, (s.cd || 5) * 0.85),
        source: `Hồn Kỹ Võ Hồn (${soul.n})`,
      });
    });
  }
  // Always include foundational manuals + unlock extra manuals from dungeons / ascension / alchemy
  out.push(SECRET_MANUALS[0], SECRET_MANUALS[3]);
  const cleared = Object.keys(G.hiddenDungeonsCleared || {}).length;
  if (cleared >= 1 || (G.P && G.P.alchemyTalent)) out.push(SECRET_MANUALS[1]);
  if (cleared >= 2 || (G.P && G.P.lv >= 35)) out.push(SECRET_MANUALS[2]);
  if (G.P && (G.P.ascended || G.P.lv >= 55)) out.push(SECRET_MANUALS[4]);
  if (G.P && Array.isArray(G.P.ownedManuals)) {
    for (const mid of G.P.ownedManuals) {
      const m = MANUALS_300_BY_ID[mid] || DIVINE_MANUALS_BY_ID[mid];
      if (!m) continue;
      out.push({
        id: m.id,
        name: m.n,
        type: m.t || 'aoe',
        dmgMult: m.d || 2.0,
        range: m.range || 220,
        color: m.color || '#ffd54a',
        cd: m.cd || 6,
        rarity: m.rarity,
        isDivineManual: !!m.isDivineManual,
        source: m.isDivineManual ? '🌟 Công Pháp THẦN THÁNH (Cấm Truyền)' : `📜 Công Pháp [${m.rarityLabel}]`,
      });
    }
  }
  if (G.P && Array.isArray(G.P.uniqueManuals)) {
    for (const um of G.P.uniqueManuals) {
      out.push({ ...um, source: `🌟 Công Pháp Độc Nhất (${um.fromNpc || 'Cao Nhân Ẩn Thế'})` });
    }
  }
  return out;
}

export function teachSkillToUnit(G, unit, skillDef) {
  if (!G || !G.P || !unit || !skillDef) return { ok: false, error: 'Dữ liệu truyền công không hợp lệ.' };
  if (isDivineManual(skillDef)) {
    return { ok: false, blockedDivine: true, error: DIVINE_TEACH_BLOCK_MSG };
  }
  if (unit.stage === 'infant') {
    return { ok: false, error: 'Hài nhi đang ở giai đoạn Ấu Thơ, hãy nuôi tới Thiếu Niên mới có thể truyền dạy võ công!' };
  }
  if (!Array.isArray(unit.learnedSkills)) unit.learnedSkills = [];
  const maxSlots = getMaxSkillsForQuality(unit.quality || 'spirit');
  if (unit.learnedSkills.some((s) => s.id === skillDef.id)) {
    return { ok: false, error: `${unit.name} đã học chiêu "${skillDef.name}" rồi.` };
  }
  if (unit.learnedSkills.length >= maxSlots) {
    return { ok: false, error: `${unit.name} đã đạt tối đa ${maxSlots} chiêu thức cho phẩm chất hiện tại.` };
  }
  const mpCost = 20;
  if ((G.P.mp || 0) < mpCost) {
    return { ok: false, error: `Cần ${mpCost} Nội Năng để truyền thụ linh khí!` };
  }
  G.P.mp -= mpCost;
  const vfxMeta = resolveTaughtSkillVfxMeta(skillDef) || {};
  if (vfxMeta.factionId) preloadSkillVfxForClass(vfxMeta.factionId);
  if (vfxMeta.vfxRecipeId && String(vfxMeta.vfxRecipeId).startsWith('nc_')) preloadNonClassVfxForSkill(vfxMeta.vfxRecipeId);
  unit.learnedSkills.push({
    id: skillDef.id,
    skillId: vfxMeta.skillId || skillDef.skillId || skillDef.id,
    factionId: vfxMeta.factionId || skillDef.factionId || null,
    slotIndex: vfxMeta.slotIndex ?? skillDef.slotIndex ?? null,
    vfxRecipeId: vfxMeta.vfxRecipeId || skillDef.vfxRecipeId || null,
    mechanicType: vfxMeta.mechanicType || skillDef.mechanicType || null,
    name: skillDef.name,
    type: skillDef.type,
    dmgMult: skillDef.dmgMult,
    range: vfxMeta.range || skillDef.range,
    radius: vfxMeta.radius || skillDef.radius || 140,
    width: vfxMeta.width || skillDef.width || 64,
    coneAngle: vfxMeta.coneAngle || skillDef.coneAngle || 105,
    color: vfxMeta.elemColor || skillDef.color,
    elemColor2: vfxMeta.elemColor2 || skillDef.elemColor2 || '#ffffff',
    glyph: vfxMeta.glyph || skillDef.glyph || '道',
    cd: skillDef.cd,
    masteryXp: 0,
  });

  // Golden Qi Transfer VFX
  if (Array.isArray(G.FX)) {
    G.FX.push({ k: 'r', x: G.P.x, y: G.P.y, r: 90, c: '#ffd54f', life: 0.7, m: 0.7 });
    G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 34, txt: `✨ Truyền Công: ${skillDef.name}!`, c: '#ffd54f', life: 1.2, m: 1.2 });
  }
  audio.playLevelUp?.();
  if (G.autoSave) G.autoSave();
  return { ok: true, count: unit.learnedSkills.length, maxSlots };
}

export function gainSkillMastery(unit, skillId, xp = 12) {
  if (!unit || !Array.isArray(unit.learnedSkills)) return null;
  const sk = unit.learnedSkills.find((s) => s.id === skillId);
  if (!sk) return null;
  sk.masteryXp = Math.min(1000, (sk.masteryXp || 0) + xp);
  return getMasteryTier(sk.masteryXp);
}

// Execute a learned skill in REAL combat with full Lot 1–4 / MOBA VFX originating from Companion!
export function castLearnedSkillInCombat(G, fighter, target, skill) {
  if (!G || !fighter || !skill) return false;
  const mastery = getMasteryTier(Number(skill.masteryXp) || 0);
  const fLv = Number.isFinite(Number(fighter.lv)) ? Math.max(1, Number(fighter.lv)) : 10;
  const rawAtk = Number(fighter.atk);
  const baseAtk = Math.max(18, Number.isFinite(rawAtk) && rawAtk > 0 ? rawAtk : (18 + fLv * 3.5));
  const rawMult = Number(skill.dmgMult ?? skill.d);
  const dmgMult = Number.isFinite(rawMult) && rawMult > 0 ? rawMult : 1.6;
  const mMult = Number.isFinite(Number(mastery?.mult)) ? Number(mastery.mult) : 1.0;
  const rawDmg = Math.round(baseAtk * dmgMult * mMult);
  const dmg = Number.isFinite(rawDmg) ? Math.max(1, rawDmg) : 18;

  const meta = resolveTaughtSkillVfxMeta(skill) || {
    skillId: skill.id,
    factionId: null,
    vfxRecipeId: null,
    mechanicType: mapFallbackMechanicForTaughtSkill(skill),
    elemColor: skill.color || '#ffd54f',
    elemColor2: '#ffffff',
    glyph: '道',
    range: skill.range || 200,
    radius: 140,
    width: 64,
    coneAngle: 105,
    fanCount: 5,
    waveCount: 0,
    waveSpan: 0,
    waveRadius: 95,
    durationMs: 560,
  };
  if (meta.factionId) preloadSkillVfxForClass(meta.factionId);
  const col = meta.elemColor || skill.color || '#ffd54f';

  // Helper: trigger full canonical VFX strictly from Companion's world coordinates (NEVER overwrites player state!)
  const emitCompanionSkillVfx = (tx, ty) => {
    const ox = Number(fighter.x) || 0;
    const oy = Number(fighter.y) || 0;
    const aimAngle = Math.atan2(ty - oy, tx - ox);
    fighter.facingX = tx < ox ? -1 : 1;
    fighter.atkAnim = 0.28;
    const castEv = buildSkillCastEvent(G, {
      casterType: 'companion',
      casterId: String(fighter.id || 'companion'),
      casterUserId: `comp_${String(fighter.id || 'unit')}`,
      classId: meta.factionId || G.sp?.id || 'lamnganthao',
      skillId: meta.skillId || skill.id,
      vfxRecipeId: meta.vfxRecipeId || null,
      mechanicType: meta.mechanicType || 'cone_slash',
      originX: ox,
      originY: oy,
      targetX: tx,
      targetY: ty,
      aimAngle,
      range: meta.range,
      radius: meta.radius,
      width: meta.width,
      coneAngle: meta.coneAngle,
      elemColor: col,
      elemColor2: meta.elemColor2,
      glyph: meta.glyph,
      fanCount: meta.fanCount,
      waveCount: meta.waveCount,
      waveSpan: meta.waveSpan,
      waveRadius: meta.waveRadius,
      durationMs: meta.durationMs,
    });
    playSkillVfx(G, castEv, { isRemote: false });
    try { broadcastSkillVfx(G, castEv); } catch { /* offline-safe */ }
    return castEv;
  };

  if (skill.type === 'heal') {
    const healAmt = Math.round((G.P.mhp || 200) * 0.14 + (fighter.lv || 10) * 3);
    G.P.hp = Math.min(G.P.mhp, G.P.hp + healAmt);
    emitCompanionSkillVfx(G.P.x, G.P.y);
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: fighter.x, y: fighter.y - 28, txt: `${skill.name}! +${healAmt}`, c: col, life: 0.9, m: 0.9 });
    }
    gainSkillMastery(fighter.sourceUnit, skill.id, 10);
    return true;
  }

  if (!target) return false;
  const ang = Math.atan2(target.y - fighter.y, target.x - fighter.x);
  emitCompanionSkillVfx(target.x, target.y);

  if (skill.type === 'proj' && typeof G.shoot === 'function') {
    G.shoot(fighter.x, fighter.y, ang, 380, dmg, 'p', col, 7, fighter.lv || 10);
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: fighter.x, y: fighter.y - 28, txt: `⚡ ${skill.name}`, c: col, life: 0.85, m: 0.85 });
    }
  } else {
    const r = Math.min(185, Math.max(95, (meta.range || skill.range || 140) * 0.7));
    if (Array.isArray(G.FX)) {
      G.FX.push({ k: 't', x: fighter.x, y: fighter.y - 28, txt: `⚔️ ${skill.name}`, c: col, life: 0.85, m: 0.85 });
    }
    if (typeof G.hurtEnemy === 'function') {
      const enemies = Array.isArray(G.E) ? G.E : [target];
      for (const e of enemies) {
        if (!e || e.dead || e.t === 'guard' || (e.t === 'npc' && !e.hostile)) continue;
        if (Math.hypot(e.x - target.x, e.y - target.y) <= r + (e.r || 16)) {
          G.hurtEnemy(e, dmg, true);
        }
      }
    }
  }

  gainSkillMastery(fighter.sourceUnit, skill.id, 14);
  return true;
}

export function openSkillTeachingModal(G, unit, titlePrefix = 'Truyền Công', onBack = null, backLabel = 'Quay lại') {
  const render = () => {
    const teachable = getPlayerTeachableSkills(G);
    const learned = Array.isArray(unit.learnedSkills) ? unit.learnedSkills : [];
    const maxSlots = getMaxSkillsForQuality(unit.quality || 'spirit');

    const learnedHtml = learned.length
      ? learned.map((s) => {
          const mt = getMasteryTier(s.masteryXp || 0);
          return `<div class="ui-city-item" style="border-left:3px solid ${mt.color}">
            <div class="ui-city-info">
              <div class="ui-city-name">${s.name}</div>
              <div class="ui-city-sub" style="color:${mt.color}">Thành thạo: ${mt.label} (${Math.floor(s.masteryXp || 0)} XP)</div>
            </div>
          </div>`;
        }).join('')
      : '<div class="ui-inspector-empty">Chưa học chiêu thức nào.</div>';

    const rows = teachable.map((s) => {
      const has = learned.some((l) => l.id === s.id);
      return `<div class="ui-city-item" style="border-left:3px solid ${s.color}">
        <div class="ui-city-info">
          <div class="ui-city-name" style="color:${s.color}">${s.name} <span style="font-size:11px;color:#524331">(${s.type.toUpperCase()} · ×${s.dmgMult.toFixed(1)})</span></div>
          <div class="ui-city-sub">${s.source} · Tốn 20 Nội Năng</div>
        </div>
        ${has
          ? '<span style="color:#1E6B3A;font-size:12px;font-weight:700">✓ Đã học</span>'
          : `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold teach-sk-btn" data-id="${s.id}">Truyền Dạy</button>`}
      </div>`;
    }).join('');

    openPage(G, {
      id: `skill_teaching_${unit.id}`,
      icon: '📜',
      title: `${titlePrefix} — ${unit.name}`,
      subtitle: `Ô võ công: ${learned.length}/${maxSlots} · Nội năng Tông Chủ: ${Math.round(G.P.mp)}/${G.P.mmp}`,
      theme: 'ink',
      isSubPage: !!onBack,
      backLabel: backLabel || 'Quay lại',
      onBack: onBack || null,
      bodyHtml: `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div class="ui-panel-title">✨ Võ Công Đã Lĩnh Ngộ (${learned.length}/${maxSlots})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${learnedHtml}</div>
          </section>
          <section class="ui-panel">
            <div class="ui-panel-title">📚 Bí Kíp Có Thể Truyền Dạy (${teachable.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${rows}</div>
          </section>
        </div>
      `,
      footerRightHtml: `${onBack ? `<button type="button" id="teachBackBtn" class="ui-btn ui-btn-sec">← ${backLabel || 'Quay lại'}</button>` : ''}<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.teach-sk-btn').forEach((b) => {
          b.onclick = () => {
            const sk = teachable.find((x) => x.id === b.dataset.id);
            const res = teachSkillToUnit(G, unit, sk);
            showToast(res.ok ? `✨ Đã truyền dạy "${sk.name}" cho ${unit.name}!` : res.error, res.ok ? 'success' : 'error');
            render();
          };
        });
        const backBtn = pageEl.querySelector('#teachBackBtn');
        if (backBtn && onBack) backBtn.onclick = () => onBack();
      },
    });
  };
  render();
}
