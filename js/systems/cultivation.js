import { openPage, closeAllPages, isMobilePopupViewport } from '../core/uiManager.js';
import { openPersonalHubPage } from '../core/personalHubShell.js';
import { getCanonicalLocalPlayerAppearance } from '../render/characterAppearanceRegistry.js';
import { MAX_LV, SAFE_TIER_LIMIT, TIER_NAMES, TIER_COLORS, realmIndex, realmLabel, xpNeed, isBottleneckLevel, getRealmInfo } from '../config/constants.js';
import { getBreakthroughItemForLevel } from '../config/balanceConstants.js';
import { countMaterialInBag } from '../config/items.js';
import { getFeatureFlag } from '../services/liveOpsService.js';
import { recalcStats } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { startTribulation } from './tribulation.js';
import { inCity } from '../config/worldData.js';

export function isMajorBreakthrough(lv) {
  return isBottleneckLevel(lv);
}

export function attemptBreakthrough(G) {
  const { P } = G;
  if (!P || P.lv >= MAX_LV) return;
  const need = xpNeed(P.lv, P);
  if (P.xp < need) {
    G.say(`Chưa đủ tu vi (${Math.floor(P.xp)}/${need}). Hãy thiền hoặc săn hồn thú!`, 3);
    return;
  }

  // Major realm breakthrough triggers Thiên Kiếp (Tribulation)
  if (isMajorBreakthrough(P.lv)) {
    if (G.inHomestead || G.inSect) {
      G.say('Gia Viên và Sơn Môn là khu bảo hộ — hãy rời ra ngoài hoang dã để Độ Kiếp!', 4.5);
      return;
    }
    if (!G.dungeon && !G.inCelestialRealm && inCity(P.x, P.y)) {
      G.say('Hộ Thành Đại Trận đang che chắn trong Thành/Trấn — hãy ra ngoài thành để Độ Kiếp tại bất kỳ đâu!', 4.5);
      return;
    }
    if (G.tribulation && G.tribulation.active) {
      G.say('Đang trong quá trình Độ Kiếp!', 2);
      return;
    }
    startTribulation(G);
    return;
  }

  // Normal minor realm breakthrough
  P.xp -= need;
  P.lv++;
  P.statPts = (P.statPts || 0) + 5;
  recalcStats(P);
  P.hp = P.mhp;
  P.mp = P.mmp;
  audio.playBreakthrough();
  G.FX.push({ k: 'r', x: P.x, y: P.y, r: 160, c: '#ffd54a', life: 0.85, m: 0.85 });
  G.say(`Đột phá thành công lên ${realmLabel(P.lv)}! (+5 Điểm Tiềm Năng — bấm C để cộng)`, 4.5);
  G.checkQuestProgress('lv');
  G.broadcastAppearanceUpdate?.();
  if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('breakthrough');
  else G.autoSave();
}

export function startRingAbsorption(G, ring) {
  const { P } = G;
  if (!P || P.absorbing) return;

  const rIdx = realmIndex(P.lv);
  const safeTier = SAFE_TIER_LIMIT[rIdx];
  const risky = ring.tier > safeTier;
  const dur = 3.2 + ring.tier * 0.5;

  P.med = false;
  P.absorbing = {
    ring,
    timer: 0,
    dur,
    risky,
    dmgTick: 0.7,
  };

  audio.playSkill();
  if (risky) {
    G.say(`CẢNH BÁO: Hồn Hoàn ${ring.label} vượt giới hạn cảnh giới! Hấp thụ sẽ mất máu liên tục!`, 4.5);
  } else {
    G.say(`Đang hấp thụ Hồn Hoàn ${ring.label}... Đừng di chuyển hoặc bị đánh!`, 3.5);
  }
}

export function updateRingAbsorption(G, dt) {
  const { P } = G;
  if (!P || !P.absorbing) return;

  const ab = P.absorbing;
  ab.timer += dt;

  // Risky over-level ring damages player during absorption
  if (ab.risky) {
    ab.dmgTick -= dt;
    if (ab.dmgTick <= 0) {
      ab.dmgTick = 0.75;
      const menRes = Math.min(0.45, ((P.attrs && P.attrs.men) || 5) * 0.007);
      const riskDmg = Math.max(1, Math.round(P.mhp * 0.09 * (1 - menRes)));
      P.hp -= riskDmg;
      G.FX.push({ k: 't', x: P.x, y: P.y - 26, txt: `-${riskDmg} phản phệ`, c: '#ff5252', life: 0.8, m: 0.8 });
      if (P.hp <= 0) {
        P.absorbing = null;
        G.hurtPlayer(1, P.lv, true);
        return;
      }
    }
  }

  // Absorption complete -> open branch/slot selection modal!
  if (ab.timer >= ab.dur) {
    const ring = ab.ring;
    P.absorbing = null;
    // Remove ring from ground
    G.groundRings = G.groundRings.filter((r) => r !== ring);
    audio.playRingAbsorb();
    G.FX.push({ k: 'r', x: P.x, y: P.y, r: 140, c: '#ffd54a', life: 0.9, m: 0.9 });
    openRingSelectionModal(G, ring);
  }
}

export function openRingSelectionModal(G, ring) {
  const { P, sp } = G;
  const maxSlots = P.lv >= 15 ? 4 : 3;

  const slotCards = [];
  for (let i = 0; i < maxSlots; i++) {
    const sk = sp.sk[i];
    const cur = P.rings[i];
    const status = cur
      ? `Hiện tại: ${cur.age.toLocaleString('vi-VN')} năm (${cur.branchName || 'Cơ bản'})`
      : 'Ô trống — Mở khóa kỹ năng mới!';
    const lockNote = i === 3 && ring.tier < 2 ? ' (Nên dùng Tím/Đen)' : '';
    slotCards.push(`<div class="ui-city-item" style="border-left:3px solid ${cur ? '#ffd54f' : '#69f0ae'}">
      <div class="ui-city-info">
        <div class="ui-city-name">${i + 1}. ${sk.n}${lockNote}</div>
        <div class="ui-city-sub">${status}</div>
      </div>
      <button type="button" data-slot="${i}" class="ui-btn ui-btn-xs ui-btn-gold">Chọn Ô Này</button>
    </div>`);
  }

  const isMob = isMobilePopupViewport();
  openPage(G, {
    id: 'cultivation_ring_select',
    icon: '⭕',
    title: `Hấp Thụ Hồn Hoàn: ${ring.label}`,
    mobileTitle: `Hồn Hoàn: ${ring.label}`,
    subtitle: `Phẩm chất: ${TIER_NAMES[ring.tier]} · ${maxSlots === 4 ? 'Đã mở ô 4 Kim Đan' : 'Lên Kim Đan mở ô thứ 4'}`,
    theme: 'ink',
    bodyHtml: `
      <section class="ui-panel mob-no-scroll" style="max-width:720px;margin:0 auto;width:100%;height:100%">
        <div class="ui-panel-title">✨ Chọn Ô Hồn Kỹ (${TIER_NAMES[ring.tier]})</div>
        <div style="display:grid;grid-template-columns:${isMob ? 'repeat(2,minmax(0,1fr))' : '1fr'};gap:6px;flex:1;min-height:0;align-content:start">${slotCards.join('')}</div>
      </section>
    `,
    footerRightHtml: `<button type="button" data-slot="-1" class="ui-btn ui-btn-sec">Bỏ qua (+80 Tu Vi)</button>`,
    mobileFooterHtml: `<button type="button" data-slot="-1" class="ui-btn ui-btn-sec">Bỏ qua (+80 Tu Vi)</button>`,
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button[data-slot]');
        if (!b) return;
        const slot = +b.dataset.slot;
        audio.playUI();
        if (slot < 0) {
          G.gainXP(80);
          G.say('Đã chuyển hóa Hồn Hoàn thành +80 Tu Vi.', 3);
          closeAllPages(G);
          G.checkQuestProgress('ring_abs');
          return;
        }
        openBranchChoiceModal(G, slot, ring);
      };
    },
  });
}

function openBranchChoiceModal(G, slot, ring) {
  const { P, sp } = G;
  const sk = sp.sk[slot];

  openPage(G, {
    id: `cultivation_branch_${slot}`,
    icon: '🌟',
    title: `Chọn Nhánh Hồn Kỹ: ${sk.n}`,
    subtitle: `Gắn Hồn Hoàn ${ring.label} vào ô ${slot + 1} — Chọn 1 trong 2 nhánh biến thể`,
    theme: 'ink',
    isSubPage: true,
    backLabel: 'Chọn lại ô Hồn Kỹ',
    onBack: () => openRingSelectionModal(G, ring),
    bodyHtml: `
      <div class="ui-grid-2-eq" style="max-width:860px;margin:0 auto">
        ${sk.branches.map((br, bi) => `
          <section class="ui-panel" style="border-color:rgba(212,175,55,0.45)">
            <div class="ui-panel-title">⚡ Nhánh ${bi + 1}: ${br.name}</div>
            <div style="font-size:13px;color:#524331;line-height:1.55;margin-bottom:14px">${br.desc}</div>
            <button type="button" data-bi="${bi}" class="ui-btn ui-btn-gold" style="width:100%;max-width:none">✓ Chọn Nhánh Này</button>
          </section>
        `).join('')}
      </div>
    `,
    onMount: (pageEl) => {
      pageEl.onclick = (ev) => {
        const b = ev.target.closest('button[data-bi]');
        if (!b) return;
        const br = sk.branches[+b.dataset.bi];
        P.rings[slot] = {
          tier: ring.tier,
          age: ring.age,
          branchId: br.id,
          branchName: br.name,
        };
        audio.playBreakthrough();
        G.say(`Đã gắn ${ring.label} vào "${sk.n} · ${br.name}"!`, 4.5);
        G.checkQuestProgress('ring_abs');
        G.broadcastAppearanceUpdate?.();
        if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('breakthrough');
        else G.autoSave();
        closeAllPages(G);
      };
    },
  });
}

/**
 * Unified Breakthrough & Cultivation Realm Tab inside `PersonalHubShell` (v2.6.0).
 * Displays glowing Xianxia breakthrough formation, current -> next realm, Tu Vi progress,
 * Thiên Kiếp requirements, active breakthrough pill buffs, Hồn Hoàn slots, and 1-tap Breakthrough.
 */
export function openBreakthroughHub(G) {
  const { P, sp } = G || {};
  if (!P) return;
  const lv = P.lv || 1;
  const need = xpNeed(lv, P);
  const curXp = Math.floor(P.xp || 0);
  const pct = lv >= MAX_LV ? 100 : Math.min(100, Math.round((curXp / Math.max(1, need)) * 100));
  const ready = lv < MAX_LV && curXp >= need;
  const isMajor = isMajorBreakthrough(lv);
  const rInfo = getRealmInfo(lv);
  const nextLbl = lv >= MAX_LV ? 'Đỉnh Phong Đại Đạo' : realmLabel(lv + 1);
  const canonicalApp = getCanonicalLocalPlayerAppearance(G);
  const pb = P.pillBuffs || {};
  const hasBreakPill = Boolean(pb.breakthrough && pb.breakthrough.t > 0);
  const hasTribPill = Boolean(pb.tribResist && pb.tribResist.t > 0);
  const safeZoneBlocked = isMajor && (G.inHomestead || G.inSect || (!G.dungeon && !G.inCelestialRealm && inCity(P.x, P.y)));
  const reqBottleneckItem = (isMajor && getFeatureFlag('tribulation_bottleneck_item', true))
    ? getBreakthroughItemForLevel(lv)
    : null;
  const haveBottleneckQty = reqBottleneckItem ? countMaterialInBag(P, reqBottleneckItem.id) : 0;
  const missingBottleneck = Boolean(reqBottleneckItem && haveBottleneckQty < 1);

  const ringsHtml = [0, 1, 2, 3].map((i) => {
    const r = (P.rings || [])[i];
    if (!r) return `<div class="jx-break-ring-chip">⭕ Ô ${i + 1}: Trống</div>`;
    const tierIdx = Math.max(0, Math.min(TIER_COLORS.length - 1, Math.floor(Number(r.tier) || 0)));
    const col = TIER_COLORS[tierIdx] || '#B45309';
    const label = r.name && Number(r.tier) >= TIER_NAMES.length ? r.name : (TIER_NAMES[tierIdx] || 'Hồn Hoàn');
    const ageVal = Math.max(0, Math.round(Number(r.age ?? r.years ?? 0) || 0));
    return `<div class="jx-break-ring-chip" style="border-left:3px solid ${col}">⭕ ${label} · ${ageVal.toLocaleString('vi-VN')} năm</div>`;
  }).join('');

  const bodyHtml = `
    <div class="jx-break-grid">
      <section class="jx-break-stage">
        <div style="text-align:center">
          <div style="font-size:13px;font-weight:800;color:#36200D">${realmLabel(lv)}</div>
          <div style="font-size:11px;font-weight:700;color:#7C4A15">→ ${nextLbl}</div>
        </div>

        <div class="jx-break-ring-wrap ${ready ? 'ready' : ''}">
          <img class="jx-break-hero-img" src="${canonicalApp.showcasePath}" data-appearance-key="${canonicalApp.appearanceKey}" alt="${sp?.n || 'Tu Sĩ'}">
          <span class="jx-break-pct">Tu Vi ${pct}%</span>
        </div>

        <div style="width:100%;text-align:center;font-size:11.5px;font-weight:800;color:#2C1F14">
          ${lv >= MAX_LV ? '✨ Đã đạt đỉnh phong cảnh giới!' : `${curXp.toLocaleString('vi-VN')} / ${need.toLocaleString('vi-VN')} Tu Vi`}
        </div>
      </section>

      <section class="ui-panel" style="display:flex;flex-direction:column;gap:6px">
        <div class="ui-panel-title" style="display:flex;justify-content:space-between;align-items:center">
          <span>⚡ Đột Phá Cảnh Giới</span>
          <span style="font-size:11px;color:${ready ? '#15803D' : '#8C5107'}">${ready ? '✓ Đủ Điều Kiện' : 'Đang Tích Lũy'}</span>
        </div>

        <div class="jx-break-cards">
          <div class="jx-break-card">
            <b>Loại Đột Phá:</b> ${isMajor ? `🌩️ <b>Bình Cảnh Tầng 7 — Đại Cảnh Giới (${rInfo.isAscensionGate ? 'Cửu Trọng Phi Thăng Lôi Kiếp' : 'Độ Thiên Kiếp'})</b> — Phải ra ngoài thành hoang dã!` : '✨ Tiểu Cảnh Giới (Tầng ' + rInfo.layer + '/7 · +5 Điểm Tiềm Năng, hồi đầy HP/MP)'}
          </div>
          <div class="jx-break-card">
            <b>Đan Trợ Lực:</b>
            ${hasBreakPill ? `✅ Đan Đột Phá (+${Math.round(pb.breakthrough.pct || 0)}%)` : 'Chưa dùng Đan Đột Phá'}
            ${hasTribPill ? ` · ✅ Kháng Lôi Kiếp (+${Math.round(pb.tribResist.pct || 0)}%)` : ''}
          </div>
          ${reqBottleneckItem ? `
            <div class="jx-break-card" style="background:${missingBottleneck ? '#FEF2F2' : '#ECFDF5'};border-color:${missingBottleneck ? '#DC2626' : '#16A34A'}">
              <b>Vật Phẩm Đột Phá Bắt Buộc:</b>
              <span style="color:${missingBottleneck ? '#B91C1C' : '#15803D'};font-weight:800">${reqBottleneckItem.name} (${haveBottleneckQty}/1)</span>
              ${missingBottleneck
                ? `<div style="margin-top:3px;font-size:11.5px;color:#7F1D1D">⚠️ Còn thiếu 1 <b>${reqBottleneckItem.name}</b> mới có thể dẫn Lôi Kiếp! Nguồn kiếm: ${reqBottleneckItem.sources}</div>`
                : `<div style="margin-top:3px;font-size:11.5px;color:#166534">✅ Đã có sẵn — sẽ tiêu hao 1 ${reqBottleneckItem.name} ngay khi khai mở Lôi Kiếp.</div>`}
            </div>
          ` : ''}
          ${safeZoneBlocked ? `<div class="jx-break-card" style="background:#FEF3C7;border-color:#D97706">⚠️ Đang ở khu an toàn — hãy ra ngoài thành để gọi Thiên Kiếp!</div>` : ''}
          <div class="jx-break-rings-row">${ringsHtml}</div>
        </div>

        <div style="display:flex;gap:6px;margin-top:auto">
          <button type="button" class="ui-btn ui-btn-gold" id="hubBreakBtn" style="flex:1"${!ready ? ' disabled' : ''}>⚡ ${isMajor ? 'Gọi Thiên Kiếp Đột Phá' : 'Đột Phá Ngay'}</button>
          <button type="button" class="ui-btn ui-btn-sec" id="hubMeditateBtn">🧘 Thiền</button>
        </div>
      </section>
    </div>
  `;

  openPersonalHubPage(G, {
    id: 'breakthrough',
    activeTab: 'breakthrough',
    icon: '⚡',
    title: 'Đột Phá & Cảnh Giới Tu Luyện',
    mobileTitle: 'Đột Phá',
    bodyHtml,
    reopen: () => openBreakthroughHub(G),
    onMount: (pageEl) => {
      const brBtn = pageEl.querySelector('#hubBreakBtn');
      if (brBtn) {
        brBtn.onclick = () => {
          audio.playUI();
          closeAllPages(G);
          attemptBreakthrough(G);
        };
      }
      const medBtn = pageEl.querySelector('#hubMeditateBtn');
      if (medBtn) {
        medBtn.onclick = () => {
          audio.playUI();
          closeAllPages(G);
          if (G.P) {
            G.P.med = !G.P.med;
            G.say?.(G.P.med ? '🧘 Bắt đầu ngồi thiền hấp thụ linh khí...' : 'Đã dừng ngồi thiền.', 2.2);
          }
        };
      }
    },
  });
}
