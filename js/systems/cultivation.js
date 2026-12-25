import { openPage, closeAllPages, isMobilePopupViewport } from '../core/uiManager.js';
import { MAX_LV, SAFE_TIER_LIMIT, TIER_NAMES, realmIndex, realmLabel, xpNeed } from '../config/constants.js';
import { recalcStats } from '../entities/player.js';
import { audio } from '../core/audio.js';
import { startTribulation } from './tribulation.js';
import { inCity } from '../config/worldData.js';

export function isMajorBreakthrough(lv) {
  return lv > 0 && lv < MAX_LV && lv % 9 === 0;
}

export function attemptBreakthrough(G) {
  const { P } = G;
  if (!P || P.lv >= MAX_LV) return;
  const need = xpNeed(P.lv);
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
  const maxSlots = P.lv >= 19 ? 4 : 3;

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
        if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('breakthrough');
        else G.autoSave();
        closeAllPages(G);
      };
    },
  });
}
