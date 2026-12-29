// ============================================================================
// STAGE 1 LIVEOPS VIETNAMESE UI MODALS (`js/systems/liveOpsUI.js` — v2.18.0)
//
// 100% Full Vietnamese (ZERO abbreviations), reuses existing `openPage` system
// without modifying `css/popupDesignSystem.css` or `css/mobileMobaUi.css`:
//   1. Hộp Thư Hệ Thống (`openSystemMailboxModal`) + red unread badge sync
//   2. Điểm Danh 7 Ngày & Mã Quà Tặng (`openDailyCheckinAndGiftcodeModal`)
//   3. Bảng Xếp Hạng Toàn Máy Chủ 4 Bảng (`openGlobalLeaderboardModal`)
//      + 1-click shortcut to Lôi Đài Tỉ Thí (zero feature loss!)
// ============================================================================

import { openPage, showToast } from '../core/uiManager.js';
import { escapeHtml } from '../core/sanitize.js';
import { audio } from '../core/audio.js';
import { realmLabel } from '../config/constants.js';
import {
  getFeatureFlag,
  fetchSystemMailbox,
  claimSystemMail,
  fetchDailyCheckinStatus,
  claimDailyCheckin,
  redeemGiftCode,
  fetchGlobalLeaderboard,
  grantLiveOpsRewardsToPlayer,
  formatLiveOpsRewardsPreview,
  countFreeBagSlots,
  countNeededBagSlots,
  getCachedLiveOpsBadges,
  onLiveOpsBadgeChange,
} from '../services/liveOpsService.js';
import {
  mountLiveResetCountdown,
  getAuthoritativeNowMs,
  VN_UTC_OFFSET_MS,
  ONE_DAY_MS,
  formatResetCountdownHHMMSS,
} from './dailyResetClock.js';

const CHECKIN_LADDER_PREVIEW = Object.freeze([
  { day: 1, title: 'Ngày 1', reward: '15 Linh Thạch Hạ Phẩm' },
  { day: 2, title: 'Ngày 2', reward: '2 Đá Cường Hóa (Khóa)' },
  { day: 3, title: 'Ngày 3', reward: '25 Linh Thạch Hạ Phẩm' },
  { day: 4, title: 'Ngày 4', reward: '2 Linh Thảo Ngàn Năm (Khóa)' },
  { day: 5, title: 'Ngày 5', reward: '40 Linh Thạch Hạ Phẩm' },
  { day: 6, title: 'Ngày 6', reward: '3 Đá Cường Hóa + 1 Yêu Đan (Khóa)' },
  { day: 7, title: 'Ngày 7', reward: '1 Trúc Cơ Đan + 1 Bùa Bảo Hộ (Khóa)' },
]);

const LEADERBOARD_TABS = Object.freeze([
  { id: 'power', icon: '⚡', label: 'Lực Chiến' },
  { id: 'realm', icon: '🌟', label: 'Cảnh Giới' },
  { id: 'arena', icon: '⚔️', label: 'Lôi Đài' },
  { id: 'sect',  icon: '⛩️', label: 'Sơn Môn' },
]);

let _badgeSubscribed = false;

export function syncLiveOpsBadgesDOM() {
  if (typeof document === 'undefined') return;
  const { unreadMailCount, checkinCanClaimToday } = getCachedLiveOpsBadges();
  const mailEls = document.querySelectorAll('[data-liveops-mail-badge]');
  mailEls.forEach((el) => {
    if (unreadMailCount > 0) {
      el.hidden = false;
      el.textContent = unreadMailCount > 99 ? '99+' : String(unreadMailCount);
    } else {
      el.hidden = true;
      el.textContent = '';
    }
  });
  const chkEls = document.querySelectorAll('[data-liveops-checkin-badge]');
  chkEls.forEach((el) => {
    el.hidden = !checkinCanClaimToday;
    el.textContent = checkinCanClaimToday ? '!' : '';
  });
}

export function initLiveOpsBadgeSync() {
  if (!_badgeSubscribed) {
    _badgeSubscribed = true;
    onLiveOpsBadgeChange(() => syncLiveOpsBadgesDOM());
  }
  syncLiveOpsBadgesDOM();
}

function formatDateTimeVN(isoStr) {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getMsUntilNextMondayVN(explicitNowMs = null) {
  const nowMs = getAuthoritativeNowMs(explicitNowMs);
  const vnMs = nowMs + VN_UTC_OFFSET_MS;
  const vnDate = new Date(vnMs);
  const dow = vnDate.getUTCDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const daysToNextMon = dow === 0 ? 1 : (8 - dow);
  const elapsedToday = ((vnMs % ONE_DAY_MS) + ONE_DAY_MS) % ONE_DAY_MS;
  return Math.max(1000, daysToNextMon * ONE_DAY_MS - elapsedToday);
}

function formatWeeklyCountdown(ms) {
  const totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const days = Math.floor(totalSec / 86400);
  const remMs = (totalSec % 86400) * 1000;
  return `${days} ngày ${formatResetCountdownHHMMSS(remMs)}`;
}

// ============================================================================
// 1. HỘP THƯ HỆ THỐNG (SYSTEM MAILBOX)
// ============================================================================
export async function openSystemMailboxModal(G) {
  if (!G || !G.P) return;
  if (!getFeatureFlag('system_mailbox', true)) {
    showToast('Hộp Thư Hệ Thống đang tạm bảo trì.', 'warn');
    return;
  }

  let mails = [];
  let loadError = '';
  let loading = true;

  const render = () => {
    const freeSlots = countFreeBagSlots(G.P);
    let bodyHtml = '';

    if (loading) {
      bodyHtml = `
        <section class="ui-panel" style="height:100%;display:flex;align-items:center;justify-content:center">
          <div style="text-align:center;color:#5a4632;font-size:14px">📬 Đang tải Hộp Thư Hệ Thống từ máy chủ...</div>
        </section>`;
    } else if (loadError) {
      bodyHtml = `
        <section class="ui-panel" style="height:100%">
          <div class="ui-status-banner ui-status-warn">⚠️ ${escapeHtml(loadError)}</div>
          <button type="button" class="ui-btn ui-btn-gold" data-mail-refresh="1" style="margin-top:10px">🔄 Tải Lại Hộp Thư</button>
        </section>`;
    } else if (!mails.length) {
      bodyHtml = `
        <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px">
          <div style="font-size:36px">📭</div>
          <div style="font-size:14px;font-weight:700;color:#3d2b1a">Hộp thư hiện đang trống</div>
          <div style="font-size:12.5px;color:#6b543b">Thư đền bù, quà sự kiện và phần thưởng tổng kết Bảng Xếp Hạng hằng tuần sẽ được gửi vào đây.</div>
        </section>`;
    } else {
      const cards = mails.map((m) => {
        const claimed = Boolean(m.claimed);
        const att = m.attachments || m.rewards || {};
        const preview = formatLiveOpsRewardsPreview(att);
        const expText = m.expiresAt ? `Hết hạn: ${formatDateTimeVN(m.expiresAt)}` : 'Không giới hạn thời gian';
        return `
          <div class="ui-city-item" style="border-left:4px solid ${claimed ? '#9ca3af' : '#d97706'};opacity:${claimed ? '0.78' : '1'};align-items:flex-start;gap:12px">
            <div class="ui-city-info" style="flex:1;min-width:0">
              <div class="ui-city-name" style="color:${claimed ? '#5a4632' : '#92400e'}">
                ${claimed ? '✉️' : '📩'} ${escapeHtml(m.title || 'Thư Hệ Thống')}
              </div>
              <div class="ui-city-sub" style="margin-top:3px;white-space:normal;line-height:1.45">${escapeHtml(m.body || '')}</div>
              <div style="margin-top:6px;padding:6px 8px;border-radius:6px;background:rgba(217,119,6,0.09);border:1px solid rgba(180,83,9,0.22);font-size:12px;color:#3d2b1a;font-weight:600">
                ${escapeHtml(preview)}
              </div>
              <div style="margin-top:4px;font-size:11px;color:#786048">
                Người gửi: <b>${escapeHtml(m.sender || 'Hệ Thống Đấu Tu')}</b> · ${escapeHtml(expText)}
              </div>
            </div>
            <div style="flex-shrink:0;display:flex;align-items:center">
              ${claimed
                ? '<span style="font-size:12px;font-weight:700;color:#15803d;padding:6px 10px;border-radius:6px;background:#ecfdf5;border:1px solid #bbf7d0">✓ Đã Nhận</span>'
                : `<button type="button" class="ui-btn ui-btn-xs ui-btn-gold" data-mail-claim="${escapeHtml(m.id)}">🎁 Nhận Quà</button>`}
            </div>
          </div>`;
      }).join('');

      bodyHtml = `
        <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;gap:8px">
          <div class="ui-panel-title" style="display:flex;justify-content:space-between;align-items:center">
            <span>📬 Danh Sách Thư (${mails.length})</span>
            <span style="font-size:12px;color:#6b543b">Ô Túi Đồ còn trống: <b>${freeSlots}</b> ô</span>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px;flex:1;min-height:0">
            ${cards}
          </div>
        </section>`;
    }

    openPage(G, {
      id: 'liveops_mailbox',
      icon: '📬',
      title: 'Hộp Thư Hệ Thống',
      mobileTitle: 'Hộp Thư',
      subtitle: 'Nhận quà sự kiện, đền bù bảo trì và thưởng Bảng Xếp Hạng hằng tuần',
      theme: 'ink',
      bodyHtml,
      footerLeftHtml: `<button type="button" class="ui-btn ui-btn-xs ui-btn-sec" data-mail-refresh="1">🔄 Làm Mới</button>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onMount: (pageEl) => {
        pageEl.onclick = async (ev) => {
          const refBtn = ev.target.closest('button[data-mail-refresh]');
          if (refBtn) {
            audio.playUI();
            loading = true;
            loadError = '';
            render();
            await loadMails();
            return;
          }
          const claimBtn = ev.target.closest('button[data-mail-claim]');
          if (!claimBtn) return;
          const mailId = claimBtn.dataset.mailClaim;
          const mailObj = mails.find((x) => x.id === mailId);
          if (!mailObj || mailObj.claimed) return;
          audio.playUI();
          claimBtn.disabled = true;
          claimBtn.textContent = 'Đang nhận...';

          const mailAtt = mailObj.attachments || mailObj.rewards || {};
          const needed = countNeededBagSlots(G.P, mailAtt);
          const actualFree = countFreeBagSlots(G.P);
          // If rewards require 0 extra slots (pure Spirit Stones or existing stack), allow claim cleanly; otherwise pass real free slot count so Server enforces INVENTORY_FULL!
          const reportedFreeSlots = needed === 0 ? Math.max(actualFree, 1) : actualFree;

          const res = await claimSystemMail(mailId, reportedFreeSlots);
          if (res && res.ok) {
            const granted = grantLiveOpsRewardsToPlayer(G, res.rewards || mailAtt, 'system_mail');
            mailObj.claimed = true;
            audio.playPickup?.();
            showToast(`✅ Đã nhận quà thư: ${granted.summary || 'Thành công'}!`, 'success');
            if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('mail_claim');
            else G.autoSave?.();
            syncLiveOpsBadgesDOM();
            render();
          } else {
            const errMsg = res?.error || 'Không thể nhận quà thư lúc này.';
            showToast(`⚠️ ${errMsg}`, 'error');
            render();
          }
        };
      },
    });
  };

  const loadMails = async () => {
    const res = await fetchSystemMailbox();
    loading = false;
    if (res && res.ok) {
      mails = Array.isArray(res.mails) ? res.mails : [];
      loadError = '';
      syncLiveOpsBadgesDOM();
    } else {
      loadError = res?.error || 'Không thể tải danh sách thư.';
    }
    render();
  };

  render();
  await loadMails();
}

// ============================================================================
// 2. ĐIỂM DANH 7 NGÀY & MÃ QUÀ TẶNG (DAILY CHECK-IN + GIFTCODE)
// ============================================================================
export async function openDailyCheckinAndGiftcodeModal(G) {
  if (!G || !G.P) return;
  let status = null;
  let loadError = '';
  let loading = true;
  let giftFeedback = null; // { ok, msg }
  let stopTimer = null;

  const render = () => {
    if (stopTimer) { stopTimer(); stopTimer = null; }
    const checkinEnabled = getFeatureFlag('daily_checkin', true);
    const giftEnabled = getFeatureFlag('gift_codes', true);
    const claimedToday = Boolean(status?.claimedToday);
    const currentDay = Number(status?.currentDay || 1);
    const streakDay = claimedToday ? currentDay : Math.max(0, currentDay - 1);
    const nextDay = currentDay;
    const canClaim = !claimedToday && checkinEnabled;
    const freeSlots = countFreeBagSlots(G.P);

    const serverLadder = Array.isArray(status?.ladder) && status.ladder.length === 7
      ? status.ladder.map((r) => ({
        day: Number(r.day) || 1,
        title: r.label || `Ngày ${r.day}`,
        reward: formatLiveOpsRewardsPreview(r),
      }))
      : CHECKIN_LADDER_PREVIEW;

    const dayCardsHtml = serverLadder.map((item) => {
      const claimed = !canClaim
        ? item.day <= streakDay
        : item.day < nextDay;
      const isCurrent = canClaim && item.day === nextDay;
      const border = isCurrent ? '#d97706' : claimed ? '#16a34a' : 'rgba(139,108,71,0.28)';
      const bg = isCurrent ? 'rgba(254,243,199,0.75)' : claimed ? 'rgba(236,253,245,0.72)' : 'rgba(255,250,240,0.65)';
      return `
        <div style="padding:8px 10px;border-radius:8px;border:1.5px solid ${border};background:${bg};display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div>
            <div style="font-size:12.5px;font-weight:800;color:#3b2612">${item.title}${isCurrent ? ' · <span style="color:#b45309">Hôm nay</span>' : ''}</div>
            <div style="font-size:12px;color:#5a4632;margin-top:2px">${item.reward}</div>
          </div>
          <div style="font-size:12px;font-weight:700;color:${claimed ? '#15803d' : isCurrent ? '#b45309' : '#8a7359'}">
            ${claimed ? '✓ Đã nhận' : isCurrent ? '🎁 Sẵn sàng' : 'Chưa mở'}
          </div>
        </div>`;
    }).join('');

    const bodyHtml = `
      <div class="ui-grid-2-eq" style="height:100%">
        <section class="ui-panel" style="display:flex;flex-direction:column;gap:8px">
          <div class="ui-panel-title" style="display:flex;justify-content:space-between;align-items:center;gap:6px">
            <span>📅 Điểm Danh 7 Ngày Liên Tiếp</span>
            <span id="liveOpsCheckinCountdown" style="font-size:11.5px;color:#9a540c;font-weight:700">Đang đồng bộ giờ...</span>
          </div>
          ${loading ? '<div style="padding:18px;text-align:center;color:#5a4632">Đang tải trạng thái Điểm Danh...</div>'
            : loadError ? `<div class="ui-status-banner ui-status-warn">⚠️ ${escapeHtml(loadError)}</div>`
            : `
              <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">
                ${dayCardsHtml}
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:4px">
                <span style="font-size:11.5px;color:#6b543b">Chuỗi hiện tại: <b>${streakDay}/7 ngày</b> · Túi còn <b>${freeSlots}</b> ô</span>
                <button type="button" class="ui-btn ui-btn-gold" id="liveOpsClaimCheckinBtn" ${!canClaim ? 'disabled' : ''}>
                  ${!checkinEnabled ? 'Đang bảo trì' : canClaim ? `✓ Điểm Danh Ngày ${nextDay}` : '✓ Đã Điểm Danh Hôm Nay'}
                </button>
              </div>
            `}
        </section>

        <section class="ui-panel" style="display:flex;flex-direction:column;gap:10px">
          <div class="ui-panel-title">🎟️ Nhập Mã Quà Tặng (Giftcode)</div>
          <div style="font-size:12.5px;color:#524331;line-height:1.5">
            Nhập mã quà tặng sự kiện để nhận Linh Thạch và nguyên liệu tu luyện ngay lập tức. Mỗi mã chỉ áp dụng 1 lần cho mỗi tài khoản.
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <input type="text" id="liveOpsGiftcodeInput" placeholder="Nhập mã quà tặng (Ví dụ: DAUTU2026)" maxlength="32"
              style="flex:1;padding:9px 12px;border-radius:8px;border:1.5px solid #c7a97b;background:#fffaf0;color:#2c1f14;font-size:13.5px;font-weight:700;text-transform:uppercase"
              ${!giftEnabled ? 'disabled' : ''}>
            <button type="button" class="ui-btn ui-btn-jade" id="liveOpsRedeemGiftBtn" ${!giftEnabled ? 'disabled' : ''}>🎁 Đổi Mã</button>
          </div>
          ${giftFeedback ? `<div class="ui-status-banner ${giftFeedback.ok ? 'ui-status-ok' : 'ui-status-warn'}">${escapeHtml(giftFeedback.msg)}</div>` : ''}
          <div style="margin-top:auto;padding:10px;border-radius:8px;background:rgba(139,108,71,0.08);border:1px solid rgba(139,108,71,0.22);font-size:12px;color:#5a4632;line-height:1.5">
            <b>Lưu ý kinh tế công bằng:</b> Toàn bộ quà Điểm Danh và Mã Quà Tặng đều dùng vật phẩm khóa và đơn mệnh giá Linh Thạch Hạ Phẩm / Thượng Phẩm, không phát Kim Cương miễn phí để bảo vệ giá trị săn Rương Boss Bí Cảnh.
          </div>
        </section>
      </div>
    `;

    openPage(G, {
      id: 'liveops_checkin_giftcode',
      icon: '🎁',
      title: 'Điểm Danh Hằng Ngày & Mã Quà Tặng',
      mobileTitle: 'Điểm Danh & Quà',
      subtitle: 'Làm mới cố định lúc 00:00:00 theo giờ Việt Nam (UTC+7)',
      theme: 'ink',
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onClose: () => {
        if (stopTimer) { stopTimer(); stopTimer = null; }
      },
      onMount: (pageEl) => {
        const cdEl = pageEl.querySelector('#liveOpsCheckinCountdown');
        if (cdEl) {
          stopTimer = mountLiveResetCountdown(cdEl, () => {
            loadStatus();
          });
        }
        const claimBtn = pageEl.querySelector('#liveOpsClaimCheckinBtn');
        if (claimBtn) {
          claimBtn.onclick = async () => {
            if (!canClaim) return;
            audio.playUI();
            claimBtn.disabled = true;
            claimBtn.textContent = 'Đang xử lý...';
            const res = await claimDailyCheckin(countFreeBagSlots(G.P));
            if (res && res.ok) {
              const granted = grantLiveOpsRewardsToPlayer(G, res.rewards, 'daily_checkin');
              audio.playBreakthrough?.();
              showToast(`🎉 Điểm Danh Ngày ${res.streakDay || res.day || nextDay} thành công: ${granted.summary}!`, 'success');
              if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('daily_checkin');
              else G.autoSave?.();
              await loadStatus();
            } else {
              showToast(`⚠️ ${res?.error || 'Không thể điểm danh lúc này.'}`, 'error');
              render();
            }
          };
        }
        const redeemBtn = pageEl.querySelector('#liveOpsRedeemGiftBtn');
        const inputEl = pageEl.querySelector('#liveOpsGiftcodeInput');
        if (redeemBtn && inputEl) {
          const doRedeem = async () => {
            const rawCode = String(inputEl.value || '').trim().toUpperCase();
            if (!rawCode) {
              giftFeedback = { ok: false, msg: '⚠️ Vui lòng nhập mã quà tặng trước khi đổi.' };
              render();
              return;
            }
            audio.playUI();
            redeemBtn.disabled = true;
            redeemBtn.textContent = 'Đang kiểm tra...';
            const res = await redeemGiftCode(rawCode, countFreeBagSlots(G.P));
            if (res && res.ok) {
              const granted = grantLiveOpsRewardsToPlayer(G, res.rewards, 'gift_code');
              audio.playPickup?.();
              giftFeedback = { ok: true, msg: `✅ Đổi mã [${res.code}] thành công! Nhận: ${granted.summary}` };
              showToast(`🎁 Đổi mã [${res.code}] thành công!`, 'success');
              if (typeof G.saveNowMilestone === 'function') G.saveNowMilestone('gift_code');
              else G.autoSave?.();
            } else {
              giftFeedback = { ok: false, msg: `⚠️ ${res?.error || 'Mã quà tặng không hợp lệ.'}` };
              showToast(giftFeedback.msg, 'error');
            }
            render();
          };
          redeemBtn.onclick = doRedeem;
          inputEl.onkeydown = (e) => { if (e.key === 'Enter') doRedeem(); };
        }
      },
    });
  };

  const loadStatus = async () => {
    const res = await fetchDailyCheckinStatus();
    loading = false;
    if (res && res.ok) {
      status = res;
      loadError = '';
      syncLiveOpsBadgesDOM();
    } else {
      loadError = res?.error || 'Không thể tải trạng thái Điểm Danh.';
    }
    render();
  };

  render();
  await loadStatus();
}

// ============================================================================
// 3. BẢNG XẾP HẠNG TOÀN MÁY CHỦ (GLOBAL LEADERBOARD — 4 BOARDS)
// ============================================================================
export async function openGlobalLeaderboardModal(G, initialBoard = 'power') {
  if (!G || !G.P) return;
  if (!getFeatureFlag('global_leaderboard', true)) {
    showToast('Bảng Xếp Hạng Toàn Máy Chủ đang tạm bảo trì.', 'warn');
    return;
  }

  let activeBoard = LEADERBOARD_TABS.some((t) => t.id === initialBoard) ? initialBoard : 'power';
  let entries = [];
  let loading = true;
  let loadError = '';
  let weeklyTimer = null;

  const stopWeeklyTimer = () => {
    if (weeklyTimer) { clearInterval(weeklyTimer); weeklyTimer = null; }
  };

  const formatMetric = (board, row) => {
    const val = Math.round(Number(row.score ?? row.metric) || 0);
    if (board === 'power') return `${val.toLocaleString('vi-VN')} Đạo Hạnh`;
    if (board === 'realm') return `${realmLabel(Math.max(1, val))} (Cấp ${val})`;
    if (board === 'arena') return `${val.toLocaleString('vi-VN')} Trận Thắng`;
    if (board === 'sect') return `${val.toLocaleString('vi-VN')} Vinh Dự Sơn Môn`;
    return val.toLocaleString('vi-VN');
  };

  const render = () => {
    stopWeeklyTimer();
    const myUserId = String(G.user?.id || '');
    const mySectName = String(G.P?.sect?.name || '');

    let listHtml = '';
    if (loading) {
      listHtml = '<div style="padding:26px;text-align:center;color:#5a4632">🏆 Đang tải Bảng Xếp Hạng Toàn Máy Chủ...</div>';
    } else if (loadError) {
      listHtml = `<div class="ui-status-banner ui-status-warn">⚠️ ${escapeHtml(loadError)}</div>`;
    } else if (!entries.length) {
      listHtml = '<div style="padding:26px;text-align:center;color:#6b543b">Chưa có dữ liệu xếp hạng cho bảng này.</div>';
    } else {
      listHtml = entries.map((row) => {
        const rank = Number(row.rank) || 0;
        const rowName = row.displayName || row.name || 'Tu Sĩ';
        const rowAccId = String(row.accountId || row.entityId || '');
        const isMe = (activeBoard === 'sect')
          ? (mySectName && rowName === mySectName)
          : (myUserId && rowAccId === myUserId);
        const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
        const borderCol = rank === 1 ? '#eab308' : rank === 2 ? '#94a3b8' : rank === 3 ? '#d97706' : isMe ? '#16a34a' : 'rgba(139,108,71,0.22)';
        const bgCol = isMe ? 'rgba(220,252,231,0.65)' : rank <= 3 ? 'rgba(254,243,199,0.55)' : 'rgba(255,250,240,0.62)';
        const subInfo = activeBoard === 'sect'
          ? `Tông Chủ: ${escapeHtml(row.leaderName || 'Ẩn Danh')} · Cấp ${Number(row.level || 1)} · ${Number(row.memberCount || 1)} thành viên`
          : activeBoard === 'arena'
            ? `${escapeHtml(row.soulName || 'Tu Sĩ')} · Đạo Hạnh ${Number(row.daoHanh || 0).toLocaleString('vi-VN')} · Cấp ${Number(row.level || 1)}`
            : `${escapeHtml(row.realmLabel || realmLabel(row.level || 1))} · Cấp ${Number(row.level || 1)}`;
        return `
          <div style="display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:8px;border:1.5px solid ${borderCol};background:${bgCol}">
            <div style="width:42px;text-align:center;font-size:${rank <= 3 ? '18px' : '13px'};font-weight:800;color:#7c2d12">${medal}</div>
            <div style="flex:1;min-width:0">
              <div style="font-size:13.5px;font-weight:800;color:#2c1f14;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${escapeHtml(rowName)} ${isMe ? '<span style="font-size:11px;color:#15803d">(Bạn)</span>' : ''}
              </div>
              <div style="font-size:11.5px;color:#6b543b">${subInfo}</div>
            </div>
            <div style="font-size:13px;font-weight:800;color:#9a540c;text-align:right;white-space:nowrap">
              ${escapeHtml(formatMetric(activeBoard, row))}
            </div>
          </div>`;
      }).join('');
    }

    const boardTabBtns = LEADERBOARD_TABS.map((t) => {
      const isAct = t.id === activeBoard;
      return `<button type="button" data-lb-tab="${t.id}" class="ui-btn ui-btn-xs ${isAct ? 'ui-btn-gold' : 'ui-btn-sec'}" style="flex:1;min-width:105px">${t.icon} ${t.label}</button>`;
    }).join('');

    const bodyHtml = `
      <section class="ui-panel" style="height:100%;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;gap:6px;flex-wrap:wrap">${boardTabBtns}</div>
        <div class="ui-panel-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <span>🏆 Bảng Xếp Hạng Toàn Máy Chủ (Top 50)</span>
          <span id="liveOpsWeeklyCountdown" style="font-size:12px;color:#9a540c;font-weight:700">Chốt thưởng tuần (Thứ Hai 00:00): ...</span>
        </div>
        <div style="font-size:12px;color:#5a4632">
          Tổng kết tự động mỗi <b>00:00 Thứ Hai (Giờ Việt Nam)</b> · Top 1–50 nhận quà qua <b>Hộp Thư Hệ Thống</b> · Tài khoản vi phạm chống gian lận bị loại tự động.
        </div>
        <div class="ui-scroll" style="display:flex;flex-direction:column;gap:6px;flex:1;min-height:0">
          ${listHtml}
        </div>
      </section>
    `;

    openPage(G, {
      id: 'liveops_global_leaderboard',
      icon: '🏆',
      title: 'Bảng Xếp Hạng Toàn Máy Chủ',
      mobileTitle: 'Bảng Xếp Hạng',
      subtitle: 'Tự động tổng hợp trực tiếp từ dữ liệu máy chủ',
      theme: 'ink',
      bodyHtml,
      footerLeftHtml: `<button type="button" class="ui-btn ui-btn-jade" id="liveOpsOpenArenaBtn">⚔️ Mở Lôi Đài Tỉ Thí</button>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng</button>`,
      onClose: () => stopWeeklyTimer(),
      onMount: (pageEl) => {
        pageEl.querySelectorAll('button[data-lb-tab]').forEach((btn) => {
          btn.onclick = () => {
            const tabId = btn.dataset.lbTab;
            if (!tabId || tabId === activeBoard) return;
            audio.playUI();
            activeBoard = tabId;
            loading = true;
            loadError = '';
            render();
            loadBoard(activeBoard);
          };
        });
        const cdEl = pageEl.querySelector('#liveOpsWeeklyCountdown');
        if (cdEl) {
          const tick = () => {
            if (!cdEl.isConnected) { stopWeeklyTimer(); return; }
            const txt = `Chốt thưởng tuần (Thứ Hai 00:00): ${formatWeeklyCountdown(getMsUntilNextMondayVN())}`;
            if (cdEl.textContent !== txt) cdEl.textContent = txt;
          };
          tick();
          weeklyTimer = setInterval(tick, 1000);
        }
        const arenaBtn = pageEl.querySelector('#liveOpsOpenArenaBtn');
        if (arenaBtn) {
          arenaBtn.onclick = () => {
            audio.playUI();
            G.openArena?.();
          };
        }
      },
    });
  };

  const loadBoard = async (board) => {
    const res = await fetchGlobalLeaderboard(board, 50);
    if (board !== activeBoard) return;
    loading = false;
    if (res && res.ok) {
      entries = Array.isArray(res.entries) ? res.entries : [];
      loadError = '';
    } else {
      loadError = res?.error || 'Không thể tải Bảng Xếp Hạng.';
    }
    render();
  };

  render();
  await loadBoard(activeBoard);
}
