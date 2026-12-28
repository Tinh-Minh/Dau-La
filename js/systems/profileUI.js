import { realmLabel, xpNeed, TIER_NAMES, TIER_COLORS, getRealmInfo } from '../config/constants.js';
import { getDetailedStats, recalcStats, unequipInvalidGear } from '../entities/player.js';
import { resolvePlayerInnateTalent } from '../config/cultivationTalents.js';
import { getPlayerOutfitSprite, getPlayerWeaponSprite } from '../core/assetLoader.js';
import { getCanonicalLocalPlayerAppearance } from '../render/characterAppearanceRegistry.js';
import { getEquipmentItemIconSrc } from '../render/equipmentSetIcons.js';
import { ITEM_COLORS, EQUIP_SLOTS, SLOTS, SLOT_ICONS, MAX_BAG } from '../config/items.js';
import { FURNACES_32_BY_ID } from '../config/furnaces.js';
import { hasRootBoneInjury, getRootBonePenalties } from './rootBoneSystem.js';
import { audio } from '../core/audio.js';
import { getWeaponAuraProfile } from './forging.js';
import { getReputationStatus, getRecentRumors } from './rumorEngine.js';
import { openPage, closeAllPages, getCharacterNavTabs, handleCharacterNavTab, isMobilePopupViewport } from '../core/uiManager.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';
import { escapeHtml } from '../core/sanitize.js';
import { getCanonicalCurrencies, formatCanonicalCurrency, formatSpiritStones, spendCanonicalGold } from './currencyStore.js';
import { THUONG } from '../config/balanceConstants.js';

const ATTR_META = [
  { k: 'str', shortName: 'Sức Mạnh', name: 'Sức Mạnh (Lực Đạo)', desc: 'Tăng Sức Mạnh Vật Lý (+2.0/điểm) & sát thương đòn Vật Lý' },
  { k: 'spi', shortName: 'Linh Lực', name: 'Linh Lực (Trí Tuệ)', desc: 'Tăng Sức Mạnh Ma Pháp (+2.0/điểm), Nội Năng tối đa & Kháng Phép' },
  { k: 'con', shortName: 'Thể Chất', name: 'Thể Chất (Thể Phách)', desc: 'Tăng Sinh Mệnh tối đa, Giáp Vật Lý & Cương Khí Hộ Thể' },
  { k: 'agi', shortName: 'Thân Pháp', name: 'Thân Pháp (Tốc Độ)', desc: 'Tăng Tốc Độ chạy, Né Tránh & giảm hồi chiêu Lướt' },
  { k: 'men', shortName: 'Tinh Thần', name: 'Tinh Thần (Thần Thức)', desc: 'Tăng Tỉ Lệ Chí Mạng, Sát Thương Chí Mạng & Kháng Độ Kiếp' },
];

const RESET_FEE = 2 * THUONG; // 2 Thượng Phẩm (200 Hạ Phẩm)

function computePreviewStats(P, draft) {
  const draftSum = Object.values(draft).reduce((a, b) => a + b, 0);
  const availPts = Math.max(0, (P.statPts || 0) - draftSum);
  const previewP = {
    ...P,
    attrs: {
      str: (P.attrs.str || 5) + draft.str,
      spi: (P.attrs.spi || 5) + draft.spi,
      con: (P.attrs.con || 5) + draft.con,
      agi: (P.attrs.agi || 5) + draft.agi,
      men: (P.attrs.men || 5) + draft.men,
    },
  };
  recalcStats(previewP);
  return { draftSum, availPts, st: getDetailedStats(previewP) };
}

export function openProfile(G, pendingAlloc = null) {
  const { P, sp } = G;
  if (!P) return;

  const draft = pendingAlloc
    ? {
        str: pendingAlloc.str || 0,
        spi: pendingAlloc.spi || 0,
        con: pendingAlloc.con || 0,
        agi: pendingAlloc.agi || 0,
        men: pendingAlloc.men || 0,
      }
    : { str: 0, spi: 0, con: 0, agi: 0, men: 0 };

  const initCalc = computePreviewStats(P, draft);
  const { draftSum, availPts, st } = initCalc;

  const canonicalApp = getCanonicalLocalPlayerAppearance(G);
  const heroShowcasePath = canonicalApp.showcasePath;
  const pantsCol = P.eq && P.eq.pants ? (P.eq.pants.auraColor || ITEM_COLORS[P.eq.pants.t] || '#69f0ae') : null;
  const outfitNames = [];
  if (P.eq && P.eq.armor) outfitNames.push(P.eq.armor.n);
  if (P.eq && P.eq.pants) outfitNames.push(P.eq.pants.n);
  const outfitLabel = outfitNames.length ? outfitNames.join(' + ') : 'Thanh Vân Đạo Bào (Mặc định)';
  const need = xpNeed(P.lv, P);
  const xpPct = Math.min(100, Math.round((P.xp / Math.max(1, need)) * 100));
  const rInfo = getRealmInfo(P.lv || 1);
  const title = rInfo.realmName;
  const resolvedTalent = resolvePlayerInnateTalent(P);
  const physDef = resolvedTalent.physique;
  const physTier = resolvedTalent.physiqueTier;
  const rootElem = resolvedTalent.rootElement;
  const rootGrade = resolvedTalent.rootGrade;
  const dantian = resolvedTalent.dantianStage;
  const khinhCur = Math.floor(P.khinhCong ?? P.khinhCongMax ?? 35);
  const khinhMax = Math.floor(P.khinhCongMax ?? 35);

  const injured = hasRootBoneInjury(P);
  const rbPen = getRootBonePenalties(P);
  const repStatus = getReputationStatus(P);
  const rep = P.reputation || {};
  const recentRumors = getRecentRumors(P, 3);
  const activeFurnace = FURNACES_32_BY_ID[P.furnaceId] || null;
  const pb = P.pillBuffs || {};
  const activeBuffBadges = [];
  if (pb.atk && pb.atk.t > 0) activeBuffBadges.push(`Công +${Math.round(((pb.atk.mult || 1) - 1) * 100)}% (${Math.ceil(pb.atk.t)}s)`);
  if (pb.def && pb.def.t > 0) activeBuffBadges.push(`Thủ +${Math.round((pb.def.pct || 0) * 100)}% (${Math.ceil(pb.def.t)}s)`);
  if (pb.spd && pb.spd.t > 0) activeBuffBadges.push(`Tốc +${Math.round(((pb.spd.mult || 1) - 1) * 100)}% (${Math.ceil(pb.spd.t)}s)`);
  if (pb.crit && pb.crit.t > 0) activeBuffBadges.push(`Bạo +${Math.round(pb.crit.pct || 0)}% (${Math.ceil(pb.crit.t)}s)`);
  if (pb.tribResist && pb.tribResist.t > 0) activeBuffBadges.push(`Kháng Kiếp +${Math.round(pb.tribResist.pct || 0)}% (${Math.ceil(pb.tribResist.t)}s)`);
  if (pb.breakthrough && pb.breakthrough.t > 0) activeBuffBadges.push(`Đột Phá +${Math.round(pb.breakthrough.pct || 0)}% (${Math.ceil(pb.breakthrough.t)}s)`);
  if (pb.poison > 0) activeBuffBadges.push(`☠️ Phế Đan -10% Tốc (${Math.ceil(pb.poison)}s)`);
  const hasActivePillBuff = activeBuffBadges.length > 0;

  const ringsHtml = (P.rings || []).map((r, idx) => {
    if (!r) return `<div class="ring-pill empty">Ô ${idx + 1}: Trống</div>`;
    const tierIdx = Math.max(0, Math.min(TIER_COLORS.length - 1, Math.floor(Number(r.tier) || 0)));
    const col = TIER_COLORS[tierIdx] || '#ffd54a';
    const label = r.name && Number(r.tier) >= TIER_NAMES.length ? r.name : (TIER_NAMES[tierIdx] || 'Hồn Hoàn');
    const ageVal = Math.max(0, Math.round(Number(r.age ?? r.years ?? 0) || 0));
    return `<div class="ring-pill" style="border-color:${col}"><span class="ring-dot" style="background:${col}"></span>${escapeHtml(label)} · ${ageVal.toLocaleString('vi-VN')} năm</div>`;
  }).join('');

  const attrRows = ATTR_META.map((m) => {
    const baseVal = P.attrs[m.k] || 5;
    const addVal = draft[m.k] || 0;
    return `<div class="ui-stat-row" data-stat-row="${m.k}">
      <div style="min-width:0;flex:1">
        <div style="font-size:13px;font-weight:800;color:#3d240f">${m.name}</div>
        <div style="font-size:11.5px;color:#6e4e2e">${m.desc}</div>
      </div>
      <div style="font-size:15px;font-weight:800;color:#2b1d11;min-width:68px;text-align:right">
        <span id="profAttrBase_${m.k}">${baseVal}</span><span id="profAttrAdd_${m.k}" style="color:#146630;margin-left:3px">${addVal > 0 ? `+${addVal}` : ''}</span>
      </div>
      <div style="display:flex;gap:5px;flex-shrink:0">
        <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-add="${m.k}:1"${availPts < 1 ? ' disabled' : ''}>+1</button>
        <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-add="${m.k}:5"${availPts < 5 ? ' disabled' : ''}>+5</button>
      </div>
    </div>`;
  }).join('');

  const isMob = isMobilePopupViewport();
  let selectedEqSlot = EQUIP_SLOTS.find((s) => P.eq && P.eq[s]) || null;

  const renderMobEqBar = () => {
    const it = selectedEqSlot && P.eq ? P.eq[selectedEqSlot] : null;
    if (!it) return `<div style="font-size:10.5px;color:#4D391F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(realmLabel(P.lv))} · ${escapeHtml(sp.n)} · Hồn Hoàn ${(P.rings || []).filter(Boolean).length}/${(P.rings || []).length}</div>`;
    const col = ITEM_COLORS[it.t] || '#3B1E06';
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;min-width:0">
      <span style="font-size:11px;font-weight:800;color:${col};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0">${escapeHtml(it.n)}${it.enh > 0 ? ` +${it.enh}` : ''}</span>
      <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-prof-unequip="${selectedEqSlot}">Tháo</button>
    </div>`;
  };

  let bodyHtml = '';
  if (isMob) {
    const mobAttrRows = ATTR_META.map((m) => {
      const baseVal = P.attrs[m.k] || 5;
      const addVal = draft[m.k] || 0;
      return `<div class="mob-attr-row" data-stat-row="${m.k}">
        <span class="mob-attr-name">${m.shortName}</span>
        <span class="mob-attr-val"><span id="profAttrBase_${m.k}">${baseVal}</span><span id="profAttrAdd_${m.k}" style="color:#146630;margin-left:2px">${addVal > 0 ? `+${addVal}` : ''}</span></span>
        <div class="mob-attr-btns">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-add="${m.k}:1"${availPts < 1 ? ' disabled' : ''}>+1</button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-add="${m.k}:10"${availPts < 1 ? ' disabled' : ''}>+10</button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-add="${m.k}:max"${availPts < 1 ? ' disabled' : ''}>Max</button>
        </div>
      </div>`;
    }).join('');

    const eqCells = EQUIP_SLOTS.map((slot) => {
      const it = P.eq ? P.eq[slot] : null;
      const col = it ? ITEM_COLORS[it.t] : '#a9936d';
      const icoSrc = it ? getEquipmentItemIconSrc(it) : `assets/sprites/${SLOT_ICONS[slot]}.png`;
      const isSel = selectedEqSlot === slot;
      return `<button type="button" class="ui-slot-btn ${it ? 'filled' : 'empty'} ${isSel ? 'selected' : ''}" data-prof-eq="${slot}" style="--rcol:${col}" title="${SLOTS[slot]}">
        <img src="${icoSrc}" alt="${SLOTS[slot]}" class="${it ? '' : 'ghost-ico'}" style="object-fit:contain">
        ${it && it.enh > 0 ? `<span class="xx-enh-tag">+${it.enh}</span>` : ''}
        <span class="ui-slot-lbl">${SLOTS[slot]}</span>
      </button>`;
    }).join('');

    bodyHtml = `
      <div class="mob-prof-split" id="profRootGrid">
        <section class="ui-panel mob-no-scroll">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-shrink:0">
            <span style="font-size:12px;font-weight:800;color:#3B1E06;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(P.name || 'Tu Sĩ')} · ${realmLabel(P.lv)}</span>
            <span style="font-size:11.5px;font-weight:800;color:#875000;white-space:nowrap">Đạo Hạnh <b id="profDaoHanh">${st.daoHanh.toLocaleString('vi-VN')}</b></span>
          </div>
          <div class="mob-prof-stats-grid">
            <div class="mob-prof-stat-chip"><span>Sinh Mệnh</span><b id="profStatHp">${st.hp.total}</b></div>
            <div class="mob-prof-stat-chip"><span>Nội Năng</span><b id="profStatMp">${st.mp.total}</b></div>
            <div class="mob-prof-stat-chip"><span>Sức Mạnh Vật Lý</span><b id="profStatPhys" style="color:#8A3A00">${st.physicalPower.total}</b></div>
            <div class="mob-prof-stat-chip"><span>Sức Mạnh Ma Pháp</span><b id="profStatMagic" style="color:#521B8A">${st.magicPower.total}</b></div>
            <div class="mob-prof-stat-chip"><span>Giáp Vật Lý</span><b id="profStatPDef">${st.physicalDef.total}</b></div>
            <div class="mob-prof-stat-chip"><span>Kháng Phép</span><b id="profStatMDef">${st.magicDef.total}</b></div>
          </div>
          <div style="font-size:10.5px;color:#3d240f;background:#FFFDF4;border:1px solid #C29F52;border-radius:4px;padding:3px 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0" title="${escapeHtml(physDef.name)} | ${escapeHtml(rootElem.label)} ${escapeHtml(rootGrade.label)} | ${escapeHtml(dantian.name)}">
            🧬 <b style="color:${physTier.color}">${escapeHtml(physDef.name)}</b> · ${rootElem.icon} <b>${escapeHtml(rootElem.label)}</b> · 🌀 <b>${escapeHtml(dantian.name)}</b>
          </div>
          <div class="mob-attr-list" id="profAttrList">${mobAttrRows}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;padding-top:3px;border-top:1px solid #C29F52;flex-shrink:0">
            <span style="font-size:11px;font-weight:800;color:#875000;white-space:nowrap">Điểm: <b id="profAvailPts">${availPts}</b></span>
            <div style="display:flex;gap:4px">
              <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" id="profConfirmBtn" data-confirm="1"${draftSum === 0 ? ' disabled' : ''}>Cộng (+${draftSum})</button>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="profClearBtn" data-clear-draft="1"${draftSum === 0 ? ' disabled' : ''}>Hủy</button>
              <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="profResetBtn" data-reset-stats="1" title="Tẩy toàn bộ điểm đã cộng (${formatSpiritStones(RESET_FEE)})">Tẩy Điểm (${formatSpiritStones(RESET_FEE)})</button>
            </div>
          </div>
        </section>

        <section class="ui-panel mob-no-scroll">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;flex-shrink:0">
            <span style="font-size:11.5px;font-weight:800;color:#7C1D12;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">⚔️ Trang Bị (${EQUIP_SLOTS.filter((s) => P.eq && P.eq[s]).length}/12)</span>
            <span style="font-size:10.5px;color:#4D391F;white-space:nowrap">Tu Vi ${xpPct}%</span>
          </div>
          <div class="mob-eq-grid-12">${eqCells}</div>
          <div id="profMobEqBar" style="padding:4px 6px;border-radius:4px;background:#FFFDF4;border:1px solid #C29F52;flex-shrink:0">
            ${renderMobEqBar()}
          </div>
          ${injured ? `<div style="padding:3px 6px;border-radius:4px;background:#FCE8E6;border:1px solid #A31616;color:#A31616;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0">⚠️ Thương Tổn Căn Cốt (Sinh Mệnh ×${Math.round(rbPen.hpMult * 100)}%)</div>` : ''}
          ${hasActivePillBuff ? `<div style="padding:3px 6px;border-radius:4px;background:#E6F5EA;border:1px solid #146630;color:#146630;font-size:10.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:0">🧪 ${activeBuffBadges[0]}</div>` : ''}
        </section>
      </div>
    `;
  } else {
  bodyHtml = `
    <div class="ui-cols-2-left" id="profRootGrid">
      <section class="ui-panel">
        <div class="ui-panel-title">
          <span>👤 ${escapeHtml(P.name || 'Tu Sĩ')} · ${realmLabel(P.lv)}</span>
          <span style="font-size:12px;color:#9a540c">Đạo Hạnh: <b id="profDaoHanh">${st.daoHanh.toLocaleString('vi-VN')}</b></span>
        </div>
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:10px">
          <div class="xx-preview-stage prof-stage" style="min-height:175px;margin:0">
            <div class="xx-aura-ring"></div>
            <div class="xx-paperdoll">
              ${pantsCol ? `<div class="xx-pants-aura" style="--pcol:${pantsCol}"></div>` : ''}
              <img class="xx-hero-img" src="${heroShowcasePath}" data-appearance-key="${canonicalApp.appearanceKey}" alt="Nhân vật">
            </div>
            <div class="xx-outfit-lbl" title="${outfitLabel}">Trang phục: <b>${outfitLabel}</b></div>
          </div>

          <div class="prof-meta-card" style="margin:0">
            <div><b>Cảnh giới:</b> ${escapeHtml(realmLabel(P.lv))} (Tầng ${rInfo.layer}/7) · <b>Giới tính:</b> ${G.gender === 'female' ? 'Nữ' : 'Nam'}</div>
            <div><b>Võ Hồn / Phái:</b> <span style="color:#7C1D12;font-weight:800">${sp.n}</span> · <b>Hệ Sát Thương Chủ Đạo:</b> <span id="profDominantType" style="color:${st.dominantDamageType === 'magic' ? '#521B8A' : '#8A3A00'};font-weight:800">${st.dominantDamageType === 'magic' ? '✨ Ma Pháp (100%)' : '⚔️ Vật Lý (100%)'}</span> · <b>Tầm:</b> ${sp.basicRangeLabel || 'Cận chiến'}</div>
            <div><b>Thiên Phú Luyện Đan:</b> ${P.alchemyTalent === 'dan_de' ? '<span style="color:#c62828;font-weight:800">🔥 Đan Đế (Tốc +30%, Tỷ lệ cao)</span>' : 'Tu Sĩ Thường'} · <b>Đan Lô:</b> ${activeFurnace ? activeFurnace.name : 'Lò Đồng'}</div>
            <div class="prof-xp-wrap" style="margin-top:4px">
              <span>Tu Vi: ${Math.floor(P.xp).toLocaleString('vi-VN')} / ${need.toLocaleString('vi-VN')} (${xpPct}%)${rInfo.isBottleneck ? ' · ⚡ Bình Cảnh Tầng 7' : ''}</span>
              <div class="prof-xp-bar"><div style="width:${xpPct}%"></div></div>
            </div>
          </div>

          <!-- 3 DECOUPLED CULTIVATION IDENTITY BLOCKS: THỂ CHẤT | LINH CĂN | ĐAN ĐIỀN -->
          <div id="profInnate3Blocks" style="display:flex;flex-direction:column;gap:6px">
            <div class="prof-meta-card" id="profBlockPhysique" style="margin:0;border-left:4px solid ${physTier.color}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <span><b>🧬 Thể Chất:</b> <span style="color:${physTier.color};font-weight:900">${escapeHtml(physDef.name)}</span></span>
                <span style="font-size:10.5px;font-weight:800;padding:1px 6px;border-radius:999px;background:${physTier.color};color:#fff">${escapeHtml(physTier.label)}</span>
              </div>
              <div style="font-size:11px;color:#146630;margin-top:2px">✦ <b>Ưu:</b> ${escapeHtml(Array.isArray(physDef.pros) ? physDef.pros.join(' · ') : String(physDef.pros || ''))}</div>
              <div style="font-size:11px;color:#a31616;margin-top:1px">⚠ <b>Nhược:</b> ${escapeHtml(Array.isArray(physDef.cons) ? physDef.cons.join(' · ') : String(physDef.cons || ''))}</div>
            </div>

            <div class="prof-meta-card" id="profBlockSpiritRoot" style="margin:0;border-left:4px solid ${rootElem.color}">
              <div><b>🌿 Linh Căn:</b> <span style="color:${rootElem.color};font-weight:900">${rootElem.icon} ${escapeHtml(rootElem.label)} · ${escapeHtml(rootGrade.label)}</span></div>
              <div style="font-size:11px;color:#4d391f;margin-top:2px">Tốc độ Tu Vi <b>×${Number(rootGrade.xpMult || 1).toFixed(2)}</b> · Cộng hưởng chiêu <b>+${rootGrade.resonancePct}%</b></div>
            </div>

            <div class="prof-meta-card" id="profBlockDantian" style="margin:0;border-left:4px solid ${dantian.color}">
              <div><b>🌀 Đan Điền:</b> <span style="color:${dantian.color};font-weight:900">${escapeHtml(dantian.name)}</span></div>
              <div style="font-size:11px;color:#4d391f;margin-top:2px">Độ Tinh Thuần: <b>+${st.spiritPurity}%</b> · Đan Độc: <b style="color:${st.pillToxicity >= 50 ? '#a31616' : '#146630'}">${st.pillToxicity}%</b> · Khinh Khí: <b>${khinhCur}/${khinhMax}</b></div>
            </div>
          </div>

          <div class="ui-status-banner ${injured ? 'ui-status-warn' : 'ui-status-ok'}">
            ${injured
              ? `<b>⚠️ Thương Tổn Căn Cốt:</b> Sinh Mệnh ×${Math.round(rbPen.hpMult * 100)}%, Tấn Công ×${Math.round(rbPen.atkMult * 100)}%, Tu Vi ×${Math.round(rbPen.meditationMult * 100)}%, Phản phệ ${Math.round(rbPen.backlashChance * 100)}%. Cần dùng Đan Sử Thi/Thần hoặc Phế Công Học Lại (tab Võ Học).`
              : `<b>✦ Căn Cốt Khỏe Mạnh:</b> Kinh mạch thông suốt, không bị xung khắc công pháp.`}
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:#5c3718;margin-bottom:5px">Vòng Hồn Hoàn (${(P.rings || []).filter(Boolean).length}/${(P.rings || []).length})</div>
            <div class="prof-rings">${ringsHtml}</div>
          </div>

          <div class="prof-meta-card" style="margin:0;border-left:3px solid ${repStatus.color}">
            <div><b>Danh tiếng Giang Hồ:</b> <span style="color:${repStatus.color};font-weight:800">${repStatus.icon} ${repStatus.label}</span></div>
            <div style="font-size:11.5px;color:#5d4037">${repStatus.desc}</div>
            <div style="font-size:11.5px;margin-top:3px">Thương Gia: <b>${rep.merchant || 0}</b> · Đan Sư: <b>${rep.alchemy || 0}</b> · Thợ Rèn: <b>${rep.forging || 0}</b> · Tai Tiếng: <b>${rep.infamy || 0}</b> · Truy Nã: <b>${rep.wanted || 0}</b></div>
            ${recentRumors.length ? `<div style="font-size:11px;color:#6e4e2e;margin-top:4px;border-top:1px dashed #cbb07e;padding-top:4px"><b>Tin đồn gần đây:</b><br>${recentRumors.map((rm) => `• [Ngày ${rm.day}] ${rm.text}`).join('<br>')}</div>` : ''}
          </div>
        </div>
      </section>

      <section class="ui-panel">
        <div class="ui-panel-title">
          <span>✨ Cộng Điểm Tiềm Năng (Khả dụng: <b id="profAvailPts" style="color:#b45309">${availPts}</b>)</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" id="profConfirmBtn" data-confirm="1"${draftSum === 0 ? ' disabled' : ''}>Xác nhận (+${draftSum})</button>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="profClearBtn" data-clear-draft="1"${draftSum === 0 ? ' disabled' : ''}>Hủy chọn</button>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec dtdl-btn-2tier" id="profResetBtn" data-reset-stats="1" title="Tẩy toàn bộ điểm đã cộng (${formatSpiritStones(RESET_FEE)})"><span class="dtdl-btn-title">Tẩy Điểm</span><span class="dtdl-btn-cost">${formatSpiritStones(RESET_FEE)}</span></button>
          </div>
        </div>

        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:10px">
          <div id="profAttrList">${attrRows}</div>

          <div style="display:flex;flex-direction:column;gap:8px">
            <div style="font-size:12.5px;font-weight:800;color:#5c3718">
              📊 Chỉ Số Chiến Đấu Chi Tiết (Gốc + Điểm + Thể/Đan + Đồ${hasActivePillBuff ? ' + Buff Đan' : ''} = Tổng)
            </div>
            ${hasActivePillBuff ? `<div class="ui-status-banner ui-status-ok" style="margin-bottom:2px">🧪 <b>Buff Đan / Đan Lô đang hiệu lực:</b> ${activeBuffBadges.join(' · ')}</div>` : ''}

            <div class="dtdl-stat-group-card">
              <div class="dtdl-stat-group-title"><span>🛡️ Nhóm Sinh Tồn</span></div>
              <div class="dtdl-stat-list prof-stat-list">
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Sinh Mệnh Tối Đa</span><span class="dtdl-stat-val" id="profStatHp">${st.hp.base} + ${st.hp.fromRealmAndStats} + ${st.hp.fromInnateAndDantian} + ${st.hp.fromEquipAndSet} = <b>${st.hp.total}</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Nội Năng Tối Đa</span><span class="dtdl-stat-val" id="profStatMp">${st.mp.base} + ${st.mp.fromRealmAndStats} + ${st.mp.fromInnateAndDantian} + ${st.mp.fromEquipAndSet} = <b>${st.mp.total}</b> (+${st.mpRegen}/giây)</span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Giáp Vật Lý</span><span class="dtdl-stat-val" id="profStatPDef">${st.physicalDef.base} + ${st.physicalDef.fromRealmAndStats} + ${st.physicalDef.fromInnateAndDantian} + ${st.physicalDef.fromEquipAndSet} = <b>${st.physicalDef.total}</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Kháng Phép</span><span class="dtdl-stat-val" id="profStatMDef">${st.magicDef.base} + ${st.magicDef.fromRealmAndStats} + ${st.magicDef.fromInnateAndDantian} + ${st.magicDef.fromEquipAndSet} = <b>${st.magicDef.total}</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Cương Khí Hộ Thể</span><span class="dtdl-stat-val" id="profStatGuard">${st.guard.base} + ${st.guard.fromRealmAndStats} + ${st.guard.fromEquipAndSet} = <b>${st.guard.total}</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Kháng Chí Mạng</span><span class="dtdl-stat-val" id="profStatCritRes"><b>${st.critResist}%</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Kháng Khống Chế</span><span class="dtdl-stat-val" id="profStatTenacity"><b>${st.tenacity}%</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Né Tránh &amp; Tốc Độ Di Chuyển</span><span class="dtdl-stat-val" id="profStatDodge"><b>${st.dodge}%</b> · <b>${st.moveSpd}</b> px/giây</span></div>
              </div>
            </div>

            <div class="dtdl-stat-group-card">
              <div class="dtdl-stat-group-title"><span>⚔️ Nhóm Tấn Công</span></div>
              <div class="dtdl-stat-list prof-stat-list">
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Sức Mạnh Vật Lý</span><span class="dtdl-stat-val" id="profStatPhys">${st.physicalPower.base} + ${st.physicalPower.fromRealmAndStats} + ${st.physicalPower.fromInnateAndDantian} + ${st.physicalPower.fromEquipAndSet}${pb.atk && pb.atk.t > 0 ? ` ×${(pb.atk.mult || 1).toFixed(2)}` : ''} = <b style="color:#8A3A00">${st.physicalPower.total}</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Sức Mạnh Ma Pháp</span><span class="dtdl-stat-val" id="profStatMagic">${st.magicPower.base} + ${st.magicPower.fromRealmAndStats} + ${st.magicPower.fromInnateAndDantian} + ${st.magicPower.fromEquipAndSet} = <b style="color:#521B8A">${st.magicPower.total}</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Tỉ Lệ Chí Mạng / Sát Thương Chí Mạng</span><span class="dtdl-stat-val" id="profStatCrit"><b>${st.critChance}%</b> · <b>${st.critDmg}%</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Hút Sinh Mệnh / Hút Nội Năng</span><span class="dtdl-stat-val" id="profStatLeech"><b style="color:#146630">${st.lifeStealPct}%</b> · <b style="color:#104B8C">${st.manaStealPct}%</b></span></div>
              </div>
            </div>

            <div class="dtdl-stat-group-card">
              <div class="dtdl-stat-group-title"><span>🌀 Nhóm Tu Tiên &amp; Thiên Phú</span></div>
              <div class="dtdl-stat-list prof-stat-list">
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Thần Thức / Chính Xác</span><span class="dtdl-stat-val" id="profStatSense"><b>${st.spiritSense}</b> (+${st.accuracyBonus}%)</span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Tâm Cảnh / Kháng Thiên Kiếp</span><span class="dtdl-stat-val" id="profStatDaoHeart"><b>${st.daoHeart}</b> · <b>${st.tribResist}%</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Độ Tinh Thuần / Đan Độc</span><span class="dtdl-stat-val" id="profStatPurity"><b>+${st.spiritPurity}%</b> · <b style="color:${st.pillToxicity >= 50 ? '#a31616' : '#146630'}">${st.pillToxicity}%</b></span></div>
                <div class="ui-combat-cell dtdl-stat-row"><span class="dtdl-stat-lbl">Hệ Sát Thương Chủ Đạo / Khinh Khí</span><span class="dtdl-stat-val" id="profStatDominant"><b style="color:${st.dominantDamageType === 'magic' ? '#521B8A' : '#8A3A00'}">${st.dominantDamageType === 'magic' ? '✨ Ma Pháp' : '⚔️ Vật Lý'}</b> · <b>${khinhCur}/${khinhMax}</b></span></div>
              </div>
            </div>
            ${Array.isArray(st.activeSets) && st.activeSets.length > 0 ? `
              <div id="profActiveSetsBox" style="margin-top:8px;padding:7px 9px;border-radius:6px;background:#FFF8E6;border:1px solid #C89B4B;font-size:11.5px;display:flex;flex-direction:column;gap:4px">
                <div style="font-weight:800;color:#6B3C04">✦ Hiệu Ứng Bộ Trang Bị Đang Kích Hoạt (${st.activeSets.filter((x) => x.active2).length} bộ)</div>
                ${st.activeSets.map((s) => `
                  <div>
                    <b style="color:#3B1E06">${escapeHtml(s.name)} (${s.count}/4):</b>
                    <span style="color:${s.active2 ? '#146630' : '#7c6a52'};font-weight:${s.active2 ? '700' : '400'}"> [2/2] ${escapeHtml(s.bonus2Label)}</span>
                    ${s.bonus4Label ? `<span style="color:${s.active4 ? '#104B8C' : '#7c6a52'};font-weight:${s.active4 ? '700' : '400'}"> · [4/4] ${escapeHtml(s.bonus4Label)}</span>` : ''}
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </div>
      </section>
    </div>
  `;
  }

  openPersonalHubPage(G, {
    id: 'profile',
    activeTab: 'profile',
    icon: '👤',
    title: 'Hồ Sơ & Thuộc Tính Nhân Vật',
    mobileTitle: 'Nhân Vật',
    bodyHtml,
    footerLeftHtml: '',
    footerRightHtml: `
      <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-ctrlmode="1">${G.controlMode === 'pc' ? '🖥 Chế độ PC' : '📱 Chế độ Mobile'}</button>
      <button type="button" class="ui-btn ui-btn-xs ui-btn-danger" data-logout="1">Đăng xuất</button>
    `,
    reopen: () => openProfile(G, draft),
    onMount: (pageEl) => {
      // Zero-flicker in-place DOM updater: mutates ONLY exact numeric spans & button disabled flags (NEVER rebuilds popup!)
      const patchStatsInPlace = () => {
        const calc = computePreviewStats(P, draft);
        const curSt = calc.st;
        const curPb = P.pillBuffs || {};

        const setTxt = (id, val) => {
          const el = pageEl.querySelector(`#${id}`);
          if (el) el.textContent = String(val);
        };
        const setHtml = (id, val) => {
          const el = pageEl.querySelector(`#${id}`);
          if (el) el.innerHTML = val;
        };

        setTxt('profDaoHanh', curSt.daoHanh.toLocaleString('vi-VN'));
        setTxt('profAvailPts', calc.availPts);

        const confBtn = pageEl.querySelector('#profConfirmBtn');
        if (confBtn) {
          confBtn.textContent = isMob ? `Cộng (+${calc.draftSum})` : `Xác nhận (+${calc.draftSum})`;
          confBtn.disabled = calc.draftSum === 0;
        }
        const clrBtn = pageEl.querySelector('#profClearBtn');
        if (clrBtn) clrBtn.disabled = calc.draftSum === 0;

        for (const m of ATTR_META) {
          setTxt(`profAttrBase_${m.k}`, P.attrs[m.k] || 5);
          setTxt(`profAttrAdd_${m.k}`, draft[m.k] > 0 ? `+${draft[m.k]}` : '');
          const b1 = pageEl.querySelector(`button[data-add="${m.k}:1"]`);
          const b5 = pageEl.querySelector(`button[data-add="${m.k}:5"]`);
          const b10 = pageEl.querySelector(`button[data-add="${m.k}:10"]`);
          const bmax = pageEl.querySelector(`button[data-add="${m.k}:max"]`);
          if (b1) b1.disabled = calc.availPts < 1;
          if (b5) b5.disabled = calc.availPts < 5;
          if (b10) b10.disabled = calc.availPts < 1;
          if (bmax) bmax.disabled = calc.availPts < 1;
        }

        if (isMob) {
          setTxt('profStatHp', curSt.hp.total);
          setTxt('profStatMp', curSt.mp.total);
          setTxt('profStatPhys', curSt.physicalPower.total);
          setTxt('profStatMagic', curSt.magicPower.total);
          setTxt('profStatPDef', curSt.physicalDef.total);
          setTxt('profStatMDef', curSt.magicDef.total);
        } else {
          setHtml('profStatHp', `${curSt.hp.base} + ${curSt.hp.fromRealmAndStats} + ${curSt.hp.fromInnateAndDantian} + ${curSt.hp.fromEquipAndSet} = <b>${curSt.hp.total}</b>`);
          setHtml('profStatMp', `${curSt.mp.base} + ${curSt.mp.fromRealmAndStats} + ${curSt.mp.fromInnateAndDantian} + ${curSt.mp.fromEquipAndSet} = <b>${curSt.mp.total}</b> (+${curSt.mpRegen}/s)`);
          setHtml('profStatPhys', `${curSt.physicalPower.base} + ${curSt.physicalPower.fromRealmAndStats} + ${curSt.physicalPower.fromInnateAndDantian} + ${curSt.physicalPower.fromEquipAndSet}${curPb.atk && curPb.atk.t > 0 ? ` ×${(curPb.atk.mult || 1).toFixed(2)}` : ''} = <b style="color:#8A3A00">${curSt.physicalPower.total}</b>`);
          setHtml('profStatMagic', `${curSt.magicPower.base} + ${curSt.magicPower.fromRealmAndStats} + ${curSt.magicPower.fromInnateAndDantian} + ${curSt.magicPower.fromEquipAndSet} = <b style="color:#521B8A">${curSt.magicPower.total}</b>`);
          setHtml('profStatPDef', `${curSt.physicalDef.base} + ${curSt.physicalDef.fromRealmAndStats} + ${curSt.physicalDef.fromInnateAndDantian} + ${curSt.physicalDef.fromEquipAndSet} = <b>${curSt.physicalDef.total}</b>`);
          setHtml('profStatMDef', `${curSt.magicDef.base} + ${curSt.magicDef.fromRealmAndStats} + ${curSt.magicDef.fromInnateAndDantian} + ${curSt.magicDef.fromEquipAndSet} = <b>${curSt.magicDef.total}</b>`);
          setHtml('profStatGuard', `${curSt.guard.base} + ${curSt.guard.fromRealmAndStats} + ${curSt.guard.fromEquipAndSet} = <b>${curSt.guard.total}</b>`);
          setHtml('profStatCrit', `<b>${curSt.critChance}%</b> · <b>${curSt.critDmg}%</b>`);
          setHtml('profStatLeech', `<b style="color:#146630">${curSt.lifeStealPct}%</b> · <b style="color:#104B8C">${curSt.manaStealPct}%</b>`);
          setHtml('profStatSense', `<b>${curSt.spiritSense}</b> (+${curSt.accuracyBonus}%)`);
          setHtml('profStatDaoHeart', `<b>${curSt.daoHeart}</b> · <b>${curSt.tribResist}%</b>`);
          setHtml('profStatCritRes', `<b>${curSt.critResist}%</b>`);
          setHtml('profStatTenacity', `<b>${curSt.tenacity}%</b>`);
          setHtml('profStatPurity', `<b>+${curSt.spiritPurity}%</b> · <b style="color:${curSt.pillToxicity >= 50 ? '#a31616' : '#146630'}">${curSt.pillToxicity}%</b>`);
          setHtml('profStatDominant', `<b style="color:${curSt.dominantDamageType === 'magic' ? '#521B8A' : '#8A3A00'}">${curSt.dominantDamageType === 'magic' ? '✨ Phép' : '⚔️ Vật Lý'}</b> · <b>${Math.floor(P.khinhCong ?? P.khinhCongMax ?? 35)}/${Math.floor(P.khinhCongMax ?? 35)}</b>`);
          setHtml('profStatDodge', `<b>${curSt.dodge}%</b> · <b>${curSt.moveSpd}</b> px/s`);
        }

        // Also update top-bar gold display in-place via canonical currencyStore (full Vietnamese!)
        const goldEl = pageEl.querySelector('.ui-gold-pill, [data-ui-gold]');
        if (goldEl && goldEl.dataset.uiGold != null) goldEl.textContent = formatSpiritStones(getCanonicalCurrencies(P).totalHaPham);
      };

      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button');
        if (!b || b.dataset.hubTab || b.dataset.hubClose || b.dataset.uitab || b.dataset.uiClose || b.dataset.uiBack || b.dataset.pageClose) return;
        audio.playUI();

        if (b.dataset.ctrlmode) {
          G.toggleControlMode();
          b.textContent = G.controlMode === 'pc' ? '🖥 Chế độ PC' : '📱 Chế độ Mobile';
          return;
        }
        if (b.dataset.logout) {
          closeAllPages(G);
          G.logoutAccount();
          return;
        }
        if (b.dataset.profEq) {
          selectedEqSlot = b.dataset.profEq;
          pageEl.querySelectorAll('[data-prof-eq]').forEach((el) => el.classList.toggle('selected', el.dataset.profEq === selectedEqSlot));
          const bar = pageEl.querySelector('#profMobEqBar');
          if (bar) bar.innerHTML = renderMobEqBar();
          return;
        }
        if (b.dataset.profUnequip) {
          const slot = b.dataset.profUnequip;
          if (P.bag.length >= MAX_BAG) { G.say?.('Túi đồ đã đầy!', 2.5); return; }
          const it = P.eq?.[slot];
          if (it) {
            P.eq[slot] = null;
            P.bag.push(it);
            recalcStats(P);
            G.refreshSkillButtons?.();
            G.autoSave?.();
            const slotBtn = pageEl.querySelector(`button[data-prof-eq="${slot}"]`);
            if (slotBtn) {
              slotBtn.classList.remove('filled');
              slotBtn.classList.add('empty');
              slotBtn.style.setProperty('--rcol', '#a9936d');
              slotBtn.innerHTML = `<img src="assets/sprites/${SLOT_ICONS[slot]}.png" alt="${SLOTS[slot]}" class="ghost-ico"><span class="ui-slot-lbl">${SLOTS[slot]}</span>`;
            }
            const bar = pageEl.querySelector('#profMobEqBar');
            if (bar) bar.innerHTML = renderMobEqBar();
            patchStatsInPlace();
          }
          return;
        }
        if (b.dataset.add) {
          const [k, amtStr] = b.dataset.add.split(':');
          const curSum = Object.values(draft).reduce((a, c) => a + c, 0);
          const curAvail = Math.max(0, (P.statPts || 0) - curSum);
          const amt = amtStr === 'max' ? curAvail : Math.min(curAvail, +amtStr);
          if (amt > 0) {
            draft[k] = (draft[k] || 0) + amt;
            patchStatsInPlace();
          }
          return;
        }
        if (b.dataset.clearDraft) {
          draft.str = 0; draft.spi = 0; draft.con = 0; draft.agi = 0; draft.men = 0;
          patchStatsInPlace();
          return;
        }
        if (b.dataset.confirm) {
          const curSum = Object.values(draft).reduce((a, c) => a + c, 0);
          if (curSum <= 0) return;
          for (const k of Object.keys(draft)) {
            P.attrs[k] = (P.attrs[k] || 5) + draft[k];
          }
          P.statPts = Math.max(0, (P.statPts || 0) - curSum);
          P.spentPts = (P.spentPts || 0) + curSum;
          recalcStats(P);
          P.hp = Math.min(P.mhp, P.hp + draft.con * 14);
          P.mp = Math.min(P.mmp, P.mp + draft.spi * 8);
          draft.str = 0; draft.spi = 0; draft.con = 0; draft.agi = 0; draft.men = 0;
          audio.playUI();
          G.say(`Đã cộng ${curSum} điểm thuộc tính! Đạo Hạnh tăng lên ${getDetailedStats(P).daoHanh.toLocaleString('vi-VN')}.`, 3.5);
          G.scheduleDebouncedSave?.('stat_allocate', 2000);
          patchStatsInPlace();
          return;
        }
        if (b.dataset.resetStats) {
          if ((P.spentPts || 0) <= 0) {
            G.say('Bạn chưa cộng điểm tiềm năng nào để tẩy.', 2.5);
            return;
          }
          if (getCanonicalCurrencies(P).linhThach < RESET_FEE) {
            G.say(`Cần ${RESET_FEE} Linh Thạch để Tẩy Điểm!`, 3);
            return;
          }
          spendCanonicalGold(P, RESET_FEE, 'profile_reset_stats');
          P.statPts = (P.statPts || 0) + P.spentPts;
          P.spentPts = 0;
          P.attrs = { str: 5, spi: 5, con: 5, agi: 5, men: 5 };
          draft.str = 0; draft.spi = 0; draft.con = 0; draft.agi = 0; draft.men = 0;
          const removed = unequipInvalidGear(P);
          recalcStats(P);
          audio.playUI();
          if (removed.length > 0) {
            G.say(`Đã Tẩy Điểm! Tự động tháo về túi ${removed.length} món không còn đủ chỉ số: ${removed.join(', ')}.`, 4.5);
          } else {
            G.say('Đã Tẩy Điểm thành công! Toàn bộ điểm tiềm năng đã được hoàn trả.', 3.5);
          }
          G.scheduleDebouncedSave?.('stat_allocate', 2000);
          patchStatsInPlace();
        }
      };
    },
  });
}
