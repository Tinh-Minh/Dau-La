// ============================================================================
// REMOTE PLAYER INTERACTION POPUP, PRIVACY MASKING (`******`) & 15s INVITE PROMPTS
// (v2.9.0 — Fixed `onMount` wiring, 100% real 7 actions, compact tight shell!)
// ============================================================================

import { openPage, closeAllPages, showToast, isMobilePopupViewport } from '../core/uiManager.js';
import { getCanonicalRemotePlayerAppearance } from '../render/characterAppearanceRegistry.js';
import { inCity } from '../config/worldData.js';
import {
  DUEL_INVITE_TIMEOUT_MS,
  maskRemotePlayerInfo,
  togglePkRedMode,
  sendDuelInvite,
  acceptDuelInvite,
  declineDuelInvite,
  sendPartyInvite,
  acceptPartyInvite,
  declinePartyInvite,
  isPartyMember,
  isTargetInAnotherParty,
  sendFriendRequest,
  respondFriendRequest,
  removeFriend,
  getFriendRelationStatus,
  sendWaveEmote,
  sendInteractionWhisper,
  setInteractionUiHooks,
} from './playerInteractionSystem.js';
import {
  sendTradeInvite,
  acceptTradeInvite,
  declineTradeInvite,
  openTradeWindow,
} from './directTradeUI.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let _activeMenuTargetId = null;

export function refreshOpenRemotePlayerMenuIfTarget(G, targetId) {
  if (!G || !targetId || !_activeMenuTargetId) return false;
  if (String(_activeMenuTargetId).toLowerCase() !== String(targetId).toLowerCase()) return false;
  if (typeof document === 'undefined' || !document.querySelector('[data-page-id="remotePlayerMenu"]')) {
    _activeMenuTargetId = null;
    return false;
  }
  const rp = G.remotePlayers?.get(targetId);
  if (!rp) return false;
  return openRemotePlayerMenu(G, rp);
}

export function openRemotePlayerMenu(G, rp) {
  if (!G || !G.P || !rp) return false;
  _activeMenuTargetId = String(rp.id || '');
  const info = maskRemotePlayerInfo(rp);
  const isMob = isMobilePopupViewport();
  const mySafe = Boolean(G.isSafe?.() || inCity(G.P.x, G.P.y));

  const pkBadge = info.pkMode === 'pk'
    ? '<span style="color:#991B1B;font-weight:800">● PK Đỏ</span>'
    : '<span style="color:#146630;font-weight:800">● Hòa Bình</span>';

  const sameParty = isPartyMember(G, rp.id);
  const otherParty = !sameParty && isTargetInAnotherParty(G, rp);
  const partyLabel = sameParty
    ? '✓ Đã cùng Tổ Đội'
    : (otherParty ? '👥 Đã có Tổ Đội' : '👥 Mời Tổ Đội');
  const partyCls = sameParty ? 'ui-btn-sec' : (otherParty ? 'ui-btn-sec' : 'ui-btn-jade');
  const partyDisabledAttr = sameParty ? 'disabled style="max-width:none;width:100%;opacity:0.65;cursor:not-allowed"' : 'style="max-width:none;width:100%"';

  const friendRel = getFriendRelationStatus(G, rp.id);
  const friendLabel = friendRel === 'accepted'
    ? '✓ Bạn Bè (Hủy)'
    : friendRel === 'incoming_pending'
      ? '✅ Đồng Ý Kết Bạn'
      : friendRel === 'outgoing_pending'
        ? '⏳ Đã Gửi (Hủy)'
        : '🤝 Kết Bạn';
  const friendCls = friendRel === 'accepted' || friendRel === 'incoming_pending' ? 'ui-btn-jade' : 'ui-btn-sec';

  const pkBtnLabel = G.pkMode === 'pk' ? '🕊️ Tắt PK Đỏ' : '💀 Bật PK Đỏ';
  const pkBtnCls = G.pkMode === 'pk' ? 'ui-btn-sec' : 'ui-btn-danger';
  const rpBundle = getCanonicalRemotePlayerAppearance(rp);
  const avSize = isMob ? 38 : 46;

  const html = `
    <div class="rp-menu-stack" style="display:flex;flex-direction:column;gap:${isMob ? '6px' : '8px'};width:100%">
      <div class="ui-panel" style="padding:${isMob ? '7px 9px' : '10px 12px'}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div style="width:${avSize}px;height:${avSize}px;border-radius:8px;overflow:hidden;border:1.5px solid #C29F52;background:#20160c;flex-shrink:0">
            <img class="rp-avatar-img" src="${rpBundle.showcasePath}" data-appearance-key="${rpBundle.appearanceKey}" alt="${esc(info.name)}" style="width:100%;height:100%;object-fit:cover;object-position:top center;display:block">
          </div>
          <div style="min-width:0;flex:1">
            <div style="font-size:${isMob ? '13.5px' : '15px'};font-weight:800;color:#3B1E06;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(info.name)}</div>
            <div class="rp-meta-line" style="font-size:${isMob ? '11px' : '12px'};color:#4D391F;font-weight:700;margin-top:1px">${esc(info.levelText)} · ${esc(info.realmText)} · ${esc(info.classText)}</div>
            ${info.sectName ? `<div style="font-size:10.5px;color:#104B8C;font-weight:800;margin-top:1px">🏯 Sơn môn: ${esc(info.sectName)}</div>` : ''}
          </div>
          <div style="text-align:right;font-size:${isMob ? '10.5px' : '11.5px'};flex-shrink:0">
            <div>${pkBadge}</div>
            <div class="rp-daohanh-line" style="color:#875000;font-weight:800;margin-top:2px">${esc(info.daoHanhText)}</div>
          </div>
        </div>
        <div style="margin-top:6px;background:var(--popup-track-bg,#E2CE8A);border-radius:4px;height:9px;overflow:hidden;border:1px solid var(--popup-slot-border,#9E7B34)">
          <div style="height:100%;width:${info.hpPct}%;${info.hpBarStyle}"></div>
        </div>
        <div class="rp-hp-line" style="font-size:10.5px;color:#3B1E06;font-weight:800;text-align:right;margin-top:2px">${esc(info.hpText)}</div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:${isMob ? '5px' : '6px'}">
        <button type="button" class="ui-btn ui-btn-sm ui-btn-gold" data-rp-act="duel" style="max-width:none;width:100%">⚔️ Mời Tỉ Thí (1v1)</button>
        <button type="button" class="ui-btn ui-btn-sm ${pkBtnCls}" data-rp-act="pk" style="max-width:none;width:100%">${pkBtnLabel}</button>
        <button type="button" class="ui-btn ui-btn-sm ${partyCls}" data-rp-act="party" ${partyDisabledAttr}>${partyLabel}</button>
        <button type="button" class="ui-btn ui-btn-sm ui-btn-sec" data-rp-act="trade" style="max-width:none;width:100%">⚖️ Giao Dịch</button>
        <button type="button" class="ui-btn ui-btn-sm ${friendCls}" data-rp-act="friend" style="max-width:none;width:100%">${friendLabel}</button>
        <button type="button" class="ui-btn ui-btn-sm ui-btn-sec" data-rp-act="emote" style="max-width:none;width:100%">👋 Vẫy Chào</button>
      </div>

      <div class="ui-panel" style="padding:${isMob ? '6px 8px' : '8px 10px'}">
        <div style="font-size:11px;font-weight:800;color:#3B1E06;margin-bottom:4px">💬 Nhắn mật cho ${esc(info.name)}</div>
        <div style="display:flex;gap:6px;align-items:center">
          <input id="rpWhisperInput" class="ui-input" placeholder="Nhập lời nhắn..." maxlength="220" style="flex:1;min-width:0;padding:5px 8px;font-size:12px">
          <button type="button" class="ui-btn ui-btn-sm ui-btn-gold" data-rp-act="whisper" style="flex-shrink:0">Gửi</button>
        </div>
      </div>

      ${mySafe && !isMob ? '<div style="font-size:10.5px;color:#104B8C;font-weight:700;text-align:center">ℹ Vùng An Toàn: chỉ có thể Tỉ Thí 1v1, không bật PK Đỏ.</div>' : ''}
    </div>
  `;

  openPage(G, {
    id: 'remotePlayerMenu',
    title: `Tương tác: ${info.name}`,
    mobileTitle: `Tương tác: ${info.name}`,
    icon: '👤',
    theme: 'parchment',
    pageClass: 'ui-page-compact',
    bodyHtml: html,
    footerLeftHtml: '',
    footerRightHtml: isMob ? '' : '<button type="button" class="ui-btn ui-btn-sec ui-btn-sm" data-page-close="1">Đóng</button>',
    onClose: () => { _activeMenuTargetId = null; },
    onMount: (pageEl) => {
      const whisperInp = pageEl.querySelector('#rpWhisperInput');
      const doWhisper = async () => {
        const txt = (whisperInp?.value || '').trim();
        const res = await sendInteractionWhisper(G, rp, txt);
        if (res.ok) {
          if (whisperInp) whisperInp.value = '';
        } else {
          showToast(`⚠ ${res.error || 'Chưa nhập lời nhắn'}`, 'error', 2600);
        }
      };

      whisperInp?.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          doWhisper();
        }
      });

      pageEl.querySelectorAll('[data-rp-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const act = btn.getAttribute('data-rp-act');
          if (act === 'duel') {
            const res = sendDuelInvite(G, rp);
            if (!res.ok) showToast(`⚠ ${res.error}`, 'error', 2800);
            else closeAllPages(G);
          } else if (act === 'pk') {
            togglePkRedMode(G);
            openRemotePlayerMenu(G, rp);
          } else if (act === 'party') {
            // NEVER kick/leave own party when clicking party button on another player!
            const res = sendPartyInvite(G, rp);
            if (!res.ok) {
              if (res.error) showToast(`⚠ ${res.error}`, 'info', 2800);
            } else {
              closeAllPages(G);
            }
          } else if (act === 'trade') {
            const res = sendTradeInvite(G, rp);
            if (!res.ok) showToast(`⚠ ${res.error}`, 'error', 2800);
            else closeAllPages(G);
          } else if (act === 'friend') {
            btn.disabled = true;
            const rel = getFriendRelationStatus(G, rp.id);
            if (rel === 'accepted' || rel === 'outgoing_pending') {
              await removeFriend(G, rp.id, rp.name);
            } else if (rel === 'incoming_pending') {
              await respondFriendRequest(G, rp.id, rp.name, true);
            } else {
              const res = await sendFriendRequest(G, rp);
              if (!res.ok) showToast(`⚠ ${res.error}`, 'error', 2800);
            }
            openRemotePlayerMenu(G, rp);
          } else if (act === 'emote') {
            const res = sendWaveEmote(G, rp);
            if (res.ok) closeAllPages(G);
          } else if (act === 'whisper') {
            await doWhisper();
          }
        });
      });
    },
  });
  return true;
}

function openTimedInvitePrompt(G, { id, icon, title, message, subtext, acceptLabel, acceptCls = 'ui-btn-gold', expiresAt, onAccept, onDecline }) {
  if (typeof document === 'undefined') return;
  const endMs = Number(expiresAt) || (Date.now() + DUEL_INVITE_TIMEOUT_MS);
  let timerId = null;

  openPage(G, {
    id,
    title,
    mobileTitle: title,
    icon,
    theme: 'parchment',
    pageClass: 'ui-page-compact',
    bodyHtml: `
      <div style="text-align:center;display:flex;flex-direction:column;gap:8px;padding:6px 4px">
        <div style="font-size:13.5px;color:#1D1409;font-weight:700">${message}</div>
        <div style="font-size:11px;color:#4D391F">${subtext}</div>
        <div id="invCountdownLbl" style="font-size:11.5px;font-weight:800;color:#991B1B">⏱ Tự động từ chối sau: ${Math.max(1, Math.ceil((endMs - Date.now()) / 1000))}s</div>
        <div style="display:flex;gap:8px;justify-content:center;margin-top:4px">
          <button type="button" class="ui-btn ui-btn-sm ${acceptCls}" id="invAcceptBtn">${acceptLabel}</button>
          <button type="button" class="ui-btn ui-btn-sm ui-btn-sec" id="invDeclineBtn">Từ Chối</button>
        </div>
      </div>
    `,
    onClose: () => { if (timerId) clearInterval(timerId); },
    onMount: (pageEl) => {
      const lbl = pageEl.querySelector('#invCountdownLbl');
      timerId = setInterval(() => {
        const rem = Math.ceil((endMs - Date.now()) / 1000);
        if (rem <= 0) {
          clearInterval(timerId);
          onDecline?.();
          closeAllPages(G);
        } else if (lbl) {
          lbl.textContent = `⏱ Tự động từ chối sau: ${rem}s`;
        }
      }, 400);

      pageEl.querySelector('#invAcceptBtn')?.addEventListener('click', async () => {
        if (timerId) clearInterval(timerId);
        await onAccept?.();
      });
      pageEl.querySelector('#invDeclineBtn')?.addEventListener('click', () => {
        if (timerId) clearInterval(timerId);
        onDecline?.();
        closeAllPages(G);
      });
    },
  });
}

export function openIncomingDuelPrompt(G, payload) {
  openTimedInvitePrompt(G, {
    id: 'incomingDuel',
    icon: '⚔️',
    title: 'Lời Mời Tỉ Thí 1v1',
    message: `<b>${esc(payload.fromName)}</b> muốn mời bạn Tỉ Thí 1v1!`,
    subtext: 'Đếm ngược 3-2-1 · Thua không mất đồ, không tăng PK Đỏ.',
    acceptLabel: '⚔️ Chấp Nhận',
    acceptCls: 'ui-btn-gold',
    expiresAt: payload.expiresAt,
    onAccept: () => { acceptDuelInvite(G, payload); closeAllPages(G); },
    onDecline: () => declineDuelInvite(G, payload),
  });
}

export function openIncomingPartyPrompt(G, payload) {
  openTimedInvitePrompt(G, {
    id: 'incomingParty',
    icon: '👥',
    title: 'Lời Mời Tổ Đội',
    message: `<b>${esc(payload.fromName)}</b> mời bạn gia nhập Tổ Đội!`,
    subtext: 'Không đánh nhầm đồng đội · Chia sẻ Tu Vi khi săn quái cùng khu vực.',
    acceptLabel: '👥 Chấp Nhận',
    acceptCls: 'ui-btn-jade',
    expiresAt: payload.expiresAt,
    onAccept: () => { acceptPartyInvite(G, payload); closeAllPages(G); },
    onDecline: () => declinePartyInvite(G, payload),
  });
}

export function openIncomingTradePrompt(G, payload) {
  openTimedInvitePrompt(G, {
    id: 'incomingTrade',
    icon: '⚖️',
    title: 'Lời Mời Giao Dịch 1-1',
    message: `<b>${esc(payload.fromName)}</b> muốn Giao Dịch vật phẩm / Linh Thạch với bạn!`,
    subtext: 'Cơ chế 2 lần Khóa & Xác Nhận nguyên tử chống lừa đảo.',
    acceptLabel: '⚖️ Chấp Nhận',
    acceptCls: 'ui-btn-gold',
    expiresAt: payload.expiresAt,
    onAccept: async () => { await acceptTradeInvite(G, payload); },
    onDecline: () => declineTradeInvite(G, payload),
  });
}

export function openIncomingFriendPrompt(G, payload) {
  openTimedInvitePrompt(G, {
    id: 'incomingFriend',
    icon: '🤝',
    title: 'Lời Mời Kết Bạn',
    message: `<b>${esc(payload.fromName)}</b> muốn kết bạn với bạn!`,
    subtext: 'Lời mời cũng được lưu trong danh sách Bạn Bè để đồng ý bất cứ lúc nào.',
    acceptLabel: '🤝 Chấp Nhận',
    acceptCls: 'ui-btn-jade',
    expiresAt: Date.now() + 20_000,
    onAccept: async () => { await respondFriendRequest(G, payload.fromId, payload.fromName, true); closeAllPages(G); },
    onDecline: async () => { await respondFriendRequest(G, payload.fromId, payload.fromName, false); },
  });
}

// Register UI callbacks into playerInteractionSystem cleanly (avoids circular imports!)
setInteractionUiHooks({
  refreshOpenMenu: refreshOpenRemotePlayerMenuIfTarget,
  openDuelPrompt: openIncomingDuelPrompt,
  openPartyPrompt: openIncomingPartyPrompt,
  openFriendPrompt: openIncomingFriendPrompt,
  openTradePrompt: openIncomingTradePrompt,
  openTradeWindow,
});
