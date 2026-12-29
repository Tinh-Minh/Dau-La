// ============================================================================
// STAGE 1B VIETNAMESE UI MODALS (`js/systems/pkKarmaUI.js` — v2.18.1)
//
// 100% Full Vietnamese (ZERO abbreviations), reuses `openPage` without modifying
// locked CSS (`css/popupDesignSystem.css` / `css/mobileMobaUi.css`):
//   1. Hộp Xác Nhận Bật Đồ Sát PK Đỏ (`openRedPkConfirmModal`)
//   2. Bảng Lệnh Truy Nã Toàn Máy Chủ (`openBountyBoardModal`)
//   3. Giao Diện Thiên Lao (`openPrisonModal`)
//   4. Chợ Đen Huyết Châu — Huyết Ma Trấn (`openBlackMarketModal`)
// ============================================================================

import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { escapeHtml } from '../core/sanitize.js';
import { audio } from '../core/audio.js';
import { REGIONS } from '../config/worldData.js';
import { formatSpiritStones } from './currencyStore.js';
import { setWorldMapWaypoint } from '../render/worldMapCamera.js';
import {
  BLACK_MARKET_OFFERS,
  PK_TIER_STYLES,
  ensurePlayerPkState,
  getPkTier,
  getPkNameStyle,
  isInPrison,
  getPrisonRemainingSec,
  getBloodlustModifiers,
  isPkSystemEnabled,
  hasConfirmedRedPkThisSession,
  markRedPkConfirmedThisSession,
  syncPkStateFromServer,
  fetchBountyBoardServer,
  doPrisonWorkServer,
  payPrisonBailServer,
  buyBlackMarketOfferServer,
  useTinhTamDan,
} from './pkKarmaSystem.js';
import { countMaterialInBag } from '../config/items.js';

function formatMMSS(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

// ============================================================================
// 1. CẢNH BÁO XÁC NHẬN BẬT ĐỒ SÁT (PK ĐỎ)
// ============================================================================
export function toggleRedPkModeWithConfirm(G) {
  if (!G || !G.P) return;
  if (!isPkSystemEnabled()) {
    showToast('Hệ thống Đồ Sát PK Đỏ đang tạm bảo trì.', 'warn');
    return;
  }
  if (isInPrison(G.P)) {
    showToast('🔒 Đang thụ án Thiên Lao — không thể bật Đồ Sát!', 'error');
    openPrisonModal(G);
    return;
  }
  if (G.pkMode === 'pk') {
    G.pkMode = 'peace';
    G.say?.('🕊️ Đã chuyển về chế độ Hòa Bình — tuyệt đối không gây sát thương nhầm lên người Tên Trắng.', 3.2);
    showToast('🕊️ Đã bật chế độ Hòa Bình', 'success');
    G.broadcastAppearanceUpdate?.();
    return;
  }
  if (hasConfirmedRedPkThisSession()) {
    G.pkMode = 'pk';
    G.say?.('⚔️ Đã bật chế độ ĐỒ SÁT (PK Đỏ)! Cẩn trọng Sát Khí, Lệnh Truy Nã và Thiên Lao.', 3.5);
    showToast('⚔️ Đã bật chế độ Đồ Sát (PK Đỏ)', 'warn');
    G.broadcastAppearanceUpdate?.();
    return;
  }
  openRedPkConfirmModal(G);
}

export function openRedPkConfirmModal(G) {
  if (!G || !G.P) return;
  const bodyHtml = `
    <div style="display:flex;flex-direction:column;gap:10px;max-width:760px;margin:0 auto">
      <div class="ui-status-banner ui-status-warn" style="font-size:13px;line-height:1.55">
        <b>⚠️ CẢNH BÁO KÍCH HOẠT CHẾ ĐỘ ĐỒ SÁT (PK ĐỎ)</b><br>
        Khi bật Đồ Sát, đòn đánh và kỹ năng của bạn có thể tấn công người chơi khác (từ Cấp 15 trở lên) ngoài vùng an toàn.
      </div>
      <div class="ui-grid-2-eq">
        <section class="ui-panel" style="border-color:rgba(22,163,74,0.45)">
          <div class="ui-panel-title" style="color:#166534">🩸 Lợi Ích Nhánh Ma Đạo</div>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;color:#3d2b1a;line-height:1.65">
            <li>Tranh đoạt <b>Địa Mạch Hoang Dã (+220% Tu Vi)</b>, bãi Boss Thế Giới &amp; phá Lôi Kiếp địch.</li>
            <li>Hạ địch ngang cơ rơi <b>10–15% nguyên liệu không khóa</b> và nhận <b>Huyết Châu</b> đổi đồ Chợ Đen.</li>
            <li>Kích hoạt <b>Huyết Sát Cuồng Bạo</b> (+12% Sức Mạnh, +8% Hút Máu, -10% Giáp, tối đa 3 tầng / 3 phút).</li>
          </ul>
        </section>
        <section class="ui-panel" style="border-color:rgba(185,28,28,0.5)">
          <div class="ui-panel-title" style="color:#991b1b">☠️ Rủi Ro &amp; Án Phạt Nghiêm Khắc</div>
          <ul style="margin:0;padding-left:18px;font-size:12.5px;color:#3d2b1a;line-height:1.65">
            <li><b>Tên Đỏ (100–299 Sát Khí):</b> Lính Canh Thiên Thành đuổi đánh, NPC tăng giá +40%; chết rơi 25% túi không khóa &amp; giam <b>10 phút Thiên Lao</b>.</li>
            <li><b>Đỏ Thẫm (&ge; 300 Sát Khí):</b> <b>Lệnh Truy Nã Toàn Máy Chủ</b>, lộ chấm đầu lâu đỏ trên Bản Đồ; chết rơi 40% túi không khóa, <b>Tàn Phế 1 trang bị đang mặc</b> (phải chuộc tại Thợ Rèn) &amp; giam <b>25 phút Thiên Lao</b>.</li>
            <li>Đánh lệch &gt; 15 cấp phạt <b>×3 Sát Khí</b> lên thẳng Đỏ Thẫm (0 chiến lợi phẩm). Sát Khí không tự giảm khi offline!</li>
          </ul>
        </section>
      </div>
    </div>
  `;

  openPage(G, {
    id: 'pk_red_confirm',
    icon: '⚔️',
    title: 'Xác Nhận Bật Chế Độ Đồ Sát (PK Đỏ)',
    mobileTitle: 'Xác Nhận PK Đỏ',
    subtitle: 'Chế độ Hòa Bình hoàn toàn an toàn — chỉ bật Đồ Sát khi bạn chấp nhận luật giang hồ',
    theme: 'ink',
    bodyHtml,
    footerLeftHtml: `<button type="button" class="ui-btn ui-btn-sec" id="pkKeepPeaceBtn">🕊️ Giữ Chế Độ Hòa Bình</button>`,
    footerRightHtml: `<button type="button" class="ui-btn ui-btn-gold" id="pkAcceptRedBtn" style="background:linear-gradient(135deg,#b91c1c,#dc2626);color:#fff;border-color:#991b1b">⚔️ Chấp Nhận Bật Đồ Sát (PK Đỏ)</button>`,
    onMount: (pageEl) => {
      const keepBtn = pageEl.querySelector('#pkKeepPeaceBtn');
      const acceptBtn = pageEl.querySelector('#pkAcceptRedBtn');
      if (keepBtn) {
        keepBtn.onclick = () => {
          audio.playUI();
          G.pkMode = 'peace';
          closeAllPages(G);
          showToast('🕊️ Đang duy trì chế độ Hòa Bình', 'success');
        };
      }
      if (acceptBtn) {
        acceptBtn.onclick = () => {
          audio.playUI();
          markRedPkConfirmedThisSession(true);
          G.pkMode = 'pk';
          closeAllPages(G);
          G.say?.('⚔️ Đã kích hoạt chế độ ĐỒ SÁT (PK Đỏ)! Giữ vững cảnh giác trước Lính Canh và thợ săn Truy Nã.', 4.5);
          showToast('⚔️ Đã bật chế độ Đồ Sát (PK Đỏ)', 'warn');
          G.broadcastAppearanceUpdate?.();
        };
      }
    },
  });
}

// ============================================================================
// 2. BẢNG LỆNH TRUY NÃ TOÀN MÁY CHỦ (BOUNTY BOARD)
// ============================================================================
export async function openBountyBoardModal(G) {
  if (!G || !G.P) return;
  if (!isPkSystemEnabled()) {
    showToast('Bảng Lệnh Truy Nã đang tạm bảo trì.', 'warn');
    return;
  }
  ensurePlayerPkState(G.P);

  let entries = [];
  let loading = true;
  let loadError = '';

  const render = () => {
    const P = G.P;
    const style = getPkNameStyle(P);
    const bl = getBloodlustModifiers(P);
    const tinhTamCount = countMaterialInBag(P, 'tinh_tam_dan');

    let listHtml = '';
    if (loading) {
      listHtml = '<div style="padding:24px;text-align:center;color:#5a4632">☠️ Đang tải Bảng Lệnh Truy Nã Toàn Máy Chủ...</div>';
    } else if (loadError) {
      listHtml = `<div class="ui-status-banner ui-status-warn">⚠️ ${escapeHtml(loadError)}</div>`;
    } else if (!entries.length) {
      listHtml = `
        <div style="padding:26px;text-align:center;color:#5a4632">
          <div style="font-size:32px;margin-bottom:6px">⚖️</div>
          <b>Thiên hạ đang thái bình — chưa có Ma Đầu Đỏ Thẫm bị truy nã!</b>
          <div style="font-size:12px;margin-top:4px">Khi có tu sĩ tích lũy từ 300 Sát Khí trở lên, lệnh truy nã và tọa độ đầu lâu đỏ sẽ xuất hiện tại đây và trên Bản Đồ Thế Giới.</div>
        </div>`;
    } else {
      listHtml = entries.map((row) => {
        const reg = REGIONS[row.regionId] || REGIONS[0];
        const regName = reg ? reg.name : `Khu #${(row.regionId || 0) + 1}`;
        const bountyStr = formatSpiritStones(Number(row.bountyHa) || 200);
        return `
          <div class="ui-city-item" style="border-left:4px solid #b91c1c;background:rgba(254,226,226,0.42)">
            <div class="ui-city-info" style="flex:1;min-width:0">
              <div class="ui-city-name" style="color:#991b1b">
                ☠️ ${escapeHtml(row.targetName || 'Ma Đầu')} · Cấp ${Number(row.targetLevel || 15)} (${escapeHtml(row.targetRealm || '')})
              </div>
              <div class="ui-city-sub">
                Sát Khí: <b style="color:#b91c1c">${Number(row.pkKarma || 300)}</b> · Khu vực: <b>${escapeHtml(regName)}</b> (${Math.round((row.posX || 0) / 10)}, ${Math.round((row.posY || 0) / 10)})
              </div>
              <div style="font-size:12px;font-weight:800;color:#9a540c;margin-top:3px">
                💰 Thưởng Truy Nã: ${escapeHtml(bountyStr)} (+80 Điểm Chính Khí · 0 Kim Cương)
              </div>
            </div>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-bounty-pin="${Number(row.posX || 0)},${Number(row.posY || 0)}" data-bounty-lbl="${escapeHtml(row.targetName || 'Ma Đầu')}">📍 Ghim Truy Sát</button>
          </div>`;
      }).join('');
    }

    const bodyHtml = `
      <div style="display:flex;flex-direction:column;gap:8px;height:100%">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;padding:8px 12px;border-radius:8px;background:rgba(139,108,71,0.1);border:1px solid rgba(139,108,71,0.28)">
          <div style="font-size:12.5px;color:#2c1f14">
            Trạng thái của bạn: <b style="color:${style.id === 'white' ? '#166534' : style.color}">${style.prefix}${style.label}</b>
            · Sát Khí: <b>${P.pkKarma || 0}</b>
            · Chính Khí: <b>${P.righteousPoints || 0}</b>
            · Huyết Châu: <b style="color:#991b1b">${P.bloodPearls || 0}</b>
            ${bl.stacks > 0 ? ` · <span style="color:#b91c1c;font-weight:800">🩸 Huyết Sát Tầng ${bl.stacks} (${bl.remainingSec}s)</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button type="button" class="ui-btn ui-btn-xs ${G.pkMode === 'pk' ? 'ui-btn-gold' : 'ui-btn-sec'}" id="bountyTogglePkBtn">
              ${G.pkMode === 'pk' ? '⚔️ Đang Bật Đồ Sát (Tắt)' : '🕊️ Hòa Bình (Bật Đồ Sát)'}
            </button>
            ${tinhTamCount > 0 && (P.pkKarma || 0) > 0 ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-jade" id="bountyUseTinhTamBtn">🪷 Uống Tịnh Tâm Đan (${tinhTamCount})</button>` : ''}
            <button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="bountyOpenBlackMarketBtn">🩸 Chợ Đen Huyết Châu</button>
            ${isInPrison(P) ? `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" id="bountyOpenPrisonBtn">⛓️ Mở Thiên Lao</button>` : ''}
          </div>
        </div>

        <section class="ui-panel" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:6px">
          <div class="ui-panel-title" style="display:flex;justify-content:space-between;align-items:center">
            <span>☠️ Danh Sách Ma Đầu Đỏ Thẫm Đang Bị Truy Nã (${entries.length})</span>
            <span style="font-size:11.5px;color:#6b543b">Hạ gục Tên Vàng/Đỏ/Đỏ Thẫm nhận +0 Sát Khí (Tự Vệ)</span>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">
            ${listHtml}
          </div>
        </section>
      </div>
    `;

    openPage(G, {
      id: 'pk_bounty_board',
      icon: '☠️',
      title: 'Bảng Lệnh Truy Nã & Sát Khí Giang Hồ',
      mobileTitle: 'Lệnh Truy Nã',
      subtitle: 'Hạ Ma Đầu lĩnh tiền thưởng Truy Nã · Chấm đầu lâu đỏ cập nhật trực tiếp trên Bản Đồ',
      theme: 'ink',
      bodyHtml,
      footerLeftHtml: `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="bountyRefreshBtn">🔄 Làm Mới Truy Nã</button>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onMount: (pageEl) => {
        const refBtn = pageEl.querySelector('#bountyRefreshBtn');
        if (refBtn) refBtn.onclick = async () => { audio.playUI(); loading = true; render(); await loadData(); };
        const pkBtn = pageEl.querySelector('#bountyTogglePkBtn');
        if (pkBtn) pkBtn.onclick = () => { audio.playUI(); toggleRedPkModeWithConfirm(G); if (G.pkMode === 'peace') render(); };
        const bmBtn = pageEl.querySelector('#bountyOpenBlackMarketBtn');
        if (bmBtn) bmBtn.onclick = () => { audio.playUI(); openBlackMarketModal(G); };
        const prBtn = pageEl.querySelector('#bountyOpenPrisonBtn');
        if (prBtn) prBtn.onclick = () => { audio.playUI(); openPrisonModal(G); };
        const ttBtn = pageEl.querySelector('#bountyUseTinhTamBtn');
        if (ttBtn) ttBtn.onclick = async () => { audio.playUI(); await useTinhTamDan(G); await loadData(); };

        pageEl.querySelectorAll('button[data-bounty-pin]').forEach((b) => {
          b.onclick = () => {
            audio.playUI();
            const [wx, wy] = String(b.dataset.bountyPin || '0,0').split(',').map(Number);
            const lbl = `Truy Nã: ${b.dataset.bountyLbl || 'Ma Đầu'}`;
            setWorldMapWaypoint(G, { x: wx, y: wy, label: lbl, kind: 'wanted' });
            showToast(`📍 Đã ghim tọa độ truy sát [${b.dataset.bountyLbl}] trên Bản Đồ!`, 'success');
            closeAllPages(G);
          };
        });
      },
    });
  };

  const loadData = async () => {
    await syncPkStateFromServer(G);
    const res = await fetchBountyBoardServer();
    loading = false;
    if (res && res.ok) {
      entries = Array.isArray(res.entries) ? res.entries : [];
      loadError = '';
    } else {
      loadError = res?.error || 'Không thể tải Bảng Lệnh Truy Nã.';
    }
    render();
  };

  render();
  await loadData();
}

// ============================================================================
// 3. GIAO DIỆN THIÊN LAO (PRISON DETENTION & LABOR)
// ============================================================================
export function openPrisonModal(G) {
  if (!G || !G.P) return;
  ensurePlayerPkState(G.P);
  let feedback = null;
  let cdTimer = null;

  const stopTimer = () => { if (cdTimer) { clearInterval(cdTimer); cdTimer = null; } };

  const render = () => {
    stopTimer();
    const P = G.P;
    const inPris = isInPrison(P);
    const remSec = getPrisonRemainingSec(P);
    const done = Math.max(0, Number(P.prisonTasksDone) || 0);
    const req = Math.max(1, Number(P.prisonTasksRequired) || 6);
    const pct = Math.min(100, Math.round((done / req) * 100));
    const bailCostHa = (P.pkKarma || 0) >= 300 ? 900 : 300;

    const bodyHtml = !inPris
      ? `
        <section class="ui-panel" style="max-width:620px;margin:0 auto;text-align:center;padding:24px">
          <div style="font-size:38px">🕊️</div>
          <div style="font-size:16px;font-weight:800;color:#166534;margin-top:8px">Bạn đã mãn hạn Thiên Lao!</div>
          <div style="font-size:13px;color:#5a4632;margin-top:6px">Sát Khí hiện tại: <b>${P.pkKarma || 0}</b>. Hãy tu tâm dưỡng tính hoặc dùng Tịnh Tâm Đan / đánh quái ngoài bản đồ mở để tiếp tục rửa sạch Sát Khí.</div>
        </section>`
      : `
        <section class="ui-panel" style="max-width:720px;margin:0 auto;display:flex;flex-direction:column;gap:12px">
          <div class="ui-status-banner ui-status-warn">
            ⛓️ <b>BẠN ĐANG BỊ GIAM GIỮ TẠI THIÊN LAO!</b> Toàn bộ Truyền Tống Trận, Gia Viên và Cổng Bí Cảnh đều bị phong tỏa cho tới khi hoàn thành khổ sai hoặc nộp tiền chuộc.
          </div>

          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">
            <div style="padding:10px;border-radius:8px;background:rgba(185,28,28,0.08);border:1px solid rgba(185,28,28,0.28);text-align:center">
              <div style="font-size:11.5px;color:#7f1d1d">Thời Gian Giam Còn Lại</div>
              <div id="prisonCountdownText" style="font-size:20px;font-weight:900;color:#b91c1c;margin-top:2px">${formatMMSS(remSec)}</div>
            </div>
            <div style="padding:10px;border-radius:8px;background:rgba(217,119,6,0.08);border:1px solid rgba(180,83,9,0.28);text-align:center">
              <div style="font-size:11.5px;color:#78350f">Tiến Độ Khổ Sai</div>
              <div style="font-size:20px;font-weight:900;color:#b45309;margin-top:2px">${done} / ${req} lượt</div>
            </div>
            <div style="padding:10px;border-radius:8px;background:rgba(30,41,59,0.07);border:1px solid rgba(30,41,59,0.2);text-align:center">
              <div style="font-size:11.5px;color:#334155">Sát Khí Hiện Tại</div>
              <div style="font-size:20px;font-weight:900;color:#991b1b;margin-top:2px">${P.pkKarma || 0}</div>
            </div>
          </div>

          <div style="height:12px;border-radius:6px;background:rgba(139,108,71,0.2);overflow:hidden">
            <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,#d97706,#16a34a);transition:width 0.25s"></div>
          </div>

          ${feedback ? `<div class="ui-status-banner ${feedback.ok ? 'ui-status-ok' : 'ui-status-warn'}">${escapeHtml(feedback.msg)}</div>` : ''}

          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button type="button" class="ui-btn ui-btn-jade" id="prisonWorkBtn" style="flex:1;min-width:220px">
              ⛏️ Đập Đá / Chép Kinh (-90 giây · -20 Sát Khí · hồi 5 giây)
            </button>
            <button type="button" class="ui-btn ui-btn-gold" id="prisonBailBtn" style="flex:1;min-width:220px">
              💰 Nộp Tiền Chuộc Ra Sớm (${escapeHtml(formatSpiritStones(bailCostHa))})
            </button>
          </div>
          <div style="font-size:12px;color:#6b543b">
            <b>Lưu ý:</b> Nộp tiền chuộc (gấp 3× mức phạt cơ bản) giúp ra Thiên Lao ngay lập tức nhưng <b>không xóa trắng Sát Khí</b> (vẫn giữ 70% Sát Khí để đảm bảo công bằng).
          </div>
        </section>`;

    openPage(G, {
      id: 'pk_prison',
      icon: '⛓️',
      title: 'Thiên Lao — Khu Giam Giữ & Hối Quá',
      mobileTitle: 'Thiên Lao',
      subtitle: 'Hoàn thành khổ sai trực tuyến hoặc nộp tiền chuộc để rời Thiên Lao',
      theme: 'ink',
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onClose: () => stopTimer(),
      onMount: (pageEl) => {
        const cdEl = pageEl.querySelector('#prisonCountdownText');
        if (cdEl && inPris) {
          cdTimer = setInterval(() => {
            if (!cdEl.isConnected) { stopTimer(); return; }
            const rem = getPrisonRemainingSec(G.P);
            const txt = formatMMSS(rem);
            if (cdEl.textContent !== txt) cdEl.textContent = txt;
            if (rem <= 0) {
              stopTimer();
              syncPkStateFromServer(G).then(() => render());
            }
          }, 1000);
        }
        const workBtn = pageEl.querySelector('#prisonWorkBtn');
        if (workBtn) {
          workBtn.onclick = async () => {
            audio.playUI();
            workBtn.disabled = true;
            const res = await doPrisonWorkServer(G);
            if (res && res.ok) {
              audio.playPickup?.();
              feedback = {
                ok: true,
                msg: res.released
                  ? `🕊️ Hoàn tất khổ sai! Bạn đã được phóng thích khỏi Thiên Lao (Sát Khí còn ${res.pkKarma}).`
                  : `⛏️ Hoàn thành 1 lượt khổ sai (-90 giây tù, -${res.karmaReduced || 20} Sát Khí)!`,
              };
            } else {
              feedback = { ok: false, msg: `⚠️ ${res?.error || 'Đang hồi thao tác khổ sai (tối thiểu 5 giây/lượt).'}` };
            }
            render();
          };
        }
        const bailBtn = pageEl.querySelector('#prisonBailBtn');
        if (bailBtn) {
          bailBtn.onclick = async () => {
            audio.playUI();
            bailBtn.disabled = true;
            const res = await payPrisonBailServer(G);
            if (res && res.ok) {
              audio.playPickup?.();
              feedback = {
                ok: true,
                msg: `💰 Đã nộp ${formatSpiritStones(res.bailCostHa || bailCostHa)} tiền chuộc! Ra Thiên Lao thành công (Sát Khí còn ${res.pkKarma}).`,
              };
            } else {
              feedback = { ok: false, msg: `⚠️ ${res?.error || 'Không đủ Linh Thạch để nộp tiền chuộc.'}` };
            }
            render();
          };
        }
      },
    });
  };

  render();
}

// ============================================================================
// 4. CHỢ ĐEN MA VỰC — ĐỔI HUYẾT CHÂU (0 KIM CƯƠNG)
// ============================================================================
export async function openBlackMarketModal(G) {
  if (!G || !G.P) return;
  if (!isPkSystemEnabled()) {
    showToast('Chợ Đen Ma Vực đang tạm bảo trì.', 'warn');
    return;
  }
  ensurePlayerPkState(G.P);
  let feedback = null;

  const render = () => {
    const P = G.P;
    const pearls = Math.max(0, Number(P.bloodPearls) || 0);
    const cards = BLACK_MARKET_OFFERS.map((off) => {
      const canBuy = pearls >= off.costBloodPearls;
      const ownedTitle = Boolean(off.title && Array.isArray(P.titles) && P.titles.includes(off.title));
      return `
        <div class="ui-city-item" style="border-left:4px solid #991b1b;background:rgba(254,242,242,0.55)">
          <div class="ui-city-info" style="flex:1;min-width:0">
            <div class="ui-city-name" style="color:#7f1d1d">🩸 ${escapeHtml(off.name)}</div>
            <div class="ui-city-sub" style="white-space:normal">${escapeHtml(off.desc)}</div>
          </div>
          <button type="button" class="ui-btn ui-btn-xs ${ownedTitle ? 'ui-btn-sec' : canBuy ? 'ui-btn-gold' : 'ui-btn-sec'}"
            data-bm-buy="${off.id}" ${ownedTitle || !canBuy ? 'disabled' : ''}>
            ${ownedTitle ? '✓ Đã Sở Hữu' : `🩸 ${off.costBloodPearls} Huyết Châu`}
          </button>
        </div>`;
    }).join('');

    const bodyHtml = `
      <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;gap:8px">
        <div class="ui-panel-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <span>🩸 Chợ Đen Huyết Ma Trấn (Đổi Bằng Huyết Châu)</span>
          <span style="font-size:13px;color:#991b1b;font-weight:800">Huyết Châu hiện có: ${pearls} 🩸</span>
        </div>
        <div style="font-size:12px;color:#5a4632">
          Chợ Đen phục vụ mọi tu sĩ (kể cả Tên Đỏ / Đỏ Thẫm bị thành Chính Đạo từ chối). Giao dịch hoàn toàn bằng <b>Huyết Châu</b> — tuyệt đối không dùng và không phát <b>Kim Cương</b>.
        </div>
        ${feedback ? `<div class="ui-status-banner ${feedback.ok ? 'ui-status-ok' : 'ui-status-warn'}">${escapeHtml(feedback.msg)}</div>` : ''}
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px;flex:1;min-height:0">
          ${cards}
        </div>
      </section>
    `;

    openPage(G, {
      id: 'pk_black_market',
      icon: '🩸',
      title: 'Chợ Đen Ma Vực — Huyết Châu',
      mobileTitle: 'Chợ Đen',
      subtitle: 'Trao đổi bí kíp Tà Đạo, đan độc & Tịnh Tâm Đan bằng Huyết Châu',
      theme: 'ink',
      bodyHtml,
      footerLeftHtml: `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec" id="bmBackBountyBtn">☠️ Bảng Truy Nã</button>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onMount: (pageEl) => {
        const backBtn = pageEl.querySelector('#bmBackBountyBtn');
        if (backBtn) backBtn.onclick = () => { audio.playUI(); openBountyBoardModal(G); };
        pageEl.querySelectorAll('button[data-bm-buy]').forEach((btn) => {
          btn.onclick = async () => {
            audio.playUI();
            btn.disabled = true;
            const res = await buyBlackMarketOfferServer(G, btn.dataset.bmBuy);
            if (res && res.ok) {
              feedback = { ok: true, msg: `✅ Đổi thành công [${res.reward?.name || 'Vật Phẩm'}] (-${res.costBloodPearls} Huyết Châu)!` };
              showToast(feedback.msg, 'success');
            } else {
              feedback = { ok: false, msg: `⚠️ ${res?.error || 'Không thể đổi vật phẩm lúc này.'}` };
              showToast(feedback.msg, 'error');
            }
            render();
          };
        });
      },
    });
  };

  render();
  await syncPkStateFromServer(G);
  render();
}
