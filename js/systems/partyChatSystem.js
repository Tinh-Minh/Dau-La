// ============================================================================
// ISOLATED PARTY CHAT SYSTEM (`partyChatSystem.js` — v2.14.0)
//
// Strict Architectural Guarantees:
//   1. Button (`💬 Chat Nhóm`) & Panel (`#partyChatPanel`) are 100% HIDDEN when
//      not in a Party, and appear immediately when creating or joining a Party.
//   2. 100% ISOLATED from World / Trade / System / Private DM channels — zero
//      cross-posting in either direction.
//   3. Strict Join-Time Isolation (ZERO DB persistence): uses ephemeral Supabase
//      Realtime Broadcast topic `party_chat:<partyId>`. Every member records
//      `myJoinedPartyAt = Date.now()` upon joining and rejects any message with
//      `msg.partyId !== G.partyId || msg.sentAt < myJoinedPartyAt`.
//      Late joiners NEVER see messages sent prior to their join time!
//   4. Instant Total Wipe on Disband / Leave / Kick: unsubscribes channel,
//      clears `partyMessages.length = 0`, clears DOM, closes panel, hides button.
// ============================================================================

import { escapeHtml, sanitizeEntityName } from '../core/sanitize.js';
import { isMobilePopupViewport, replaceChildrenAtomic, showToast } from '../core/uiManager.js';
import { audio } from '../core/audio.js';

const MAX_PARTY_MESSAGES = 120;
const MAX_MSG_LENGTH = 220;

let _partyMessages = [];
const _seenMsgIds = new Set();
let _unreadCount = 0;
let _panelOpen = false;
let _activeChannelPartyId = null;
let _lastFeedSig = '';

let _transport = {
  subscribe: null,    // (partyId) => void
  unsubscribe: null,  // (partyId) => void
  broadcast: null,    // (partyId, payload) => boolean
};

export function setPartyChatTransport({ subscribe, unsubscribe, broadcast } = {}) {
  if (typeof subscribe === 'function') _transport.subscribe = subscribe;
  if (typeof unsubscribe === 'function') _transport.unsubscribe = unsubscribe;
  if (typeof broadcast === 'function') _transport.broadcast = broadcast;
}

function normId(id) {
  return String(id || '').trim().toLowerCase();
}

function getSelfId(G) {
  if (G?.user?.id) return String(G.user.id).trim();
  if (G?._guestRtId) return String(G._guestRtId).trim();
  return '';
}

function hasActiveParty(G) {
  return Boolean(G && G.partyId && Array.isArray(G.partyMembers) && G.partyMembers.length >= 2);
}

export function getPartyChatState() {
  return {
    partyId: _activeChannelPartyId,
    open: _panelOpen,
    unreadCount: _unreadCount,
    messages: _partyMessages.slice(),
  };
}

export function syncPartyChatMembership(G) {
  if (!G) return;
  if (!hasActiveParty(G)) {
    clearAndHidePartyChat(G);
    return;
  }

  const nextPid = String(G.partyId);
  if (_activeChannelPartyId !== nextPid) {
    // Switched to a brand-new party -> wipe any stale messages & subscribe cleanly to new topic!
    if (_activeChannelPartyId) {
      try { _transport.unsubscribe?.(_activeChannelPartyId); } catch { /* ignore */ }
    }
    _partyMessages.length = 0;
    _seenMsgIds.clear();
    _unreadCount = 0;
    _lastFeedSig = '';
    _activeChannelPartyId = nextPid;
    if (!Number.isFinite(Number(G.myJoinedPartyAt)) || Number(G.myJoinedPartyAt) <= 0) {
      G.myJoinedPartyAt = Date.now();
    }
    try { _transport.subscribe?.(nextPid); } catch { /* ignore */ }
  }

  renderPartyChatControls(G);
}

export function clearAndHidePartyChat(G = null) {
  if (_activeChannelPartyId) {
    try { _transport.unsubscribe?.(_activeChannelPartyId); } catch { /* ignore */ }
  }
  _activeChannelPartyId = null;
  _partyMessages.length = 0;
  _seenMsgIds.clear();
  _unreadCount = 0;
  _panelOpen = false;
  _lastFeedSig = '';

  if (G) {
    G.myJoinedPartyAt = 0;
  }

  if (typeof document !== 'undefined') {
    const btn = document.getElementById('partyChatToggleBtn');
    if (btn) btn.hidden = true;
    const panel = document.getElementById('partyChatPanel');
    if (panel) {
      panel.hidden = true;
      const feed = panel.querySelector('#partyChatFeed');
      if (feed) feed.replaceChildren();
      const inp = panel.querySelector('#partyChatInput');
      if (inp) inp.value = '';
    }
  }
}

export function sendPartyChatMessage(G, rawText, nowMs = Date.now()) {
  if (!hasActiveParty(G)) {
    return { ok: false, code: 'NO_PARTY', error: 'Bạn chưa ở trong Tổ Đội nào.' };
  }
  const clean = String(rawText || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, MAX_MSG_LENGTH);
  if (!clean) {
    return { ok: false, code: 'EMPTY', error: 'Vui lòng nhập nội dung tin nhắn.' };
  }

  const selfId = getSelfId(G);
  const partyId = String(G.partyId);
  if (_activeChannelPartyId !== partyId) {
    syncPartyChatMembership(G);
  }
  const sentAt = Math.max(Number(nowMs) || Date.now(), Number(G.myJoinedPartyAt || 0));
  const msg = {
    msgId: `pc_${partyId}_${sentAt}_${Math.random().toString(36).slice(2, 7)}`,
    partyId,
    senderId: selfId,
    senderName: sanitizeEntityName(G.P?.name || 'Tu Sĩ', 'Tu Sĩ', 28),
    isLeader: normId(G.partyLeaderId) === normId(selfId),
    text: clean,
    sentAt,
  };

  // Push locally for sender immediately & broadcast on ephemeral `party_chat:<partyId>` topic
  ingestIncomingPartyChatMessage(G, msg, { isSelfEcho: true });
  try {
    _transport.broadcast?.(partyId, msg);
  } catch { /* ignore */ }
  return { ok: true, message: msg };
}

export function ingestIncomingPartyChatMessage(G, rawMsg, { isSelfEcho = false } = {}) {
  if (!G || !rawMsg || !hasActiveParty(G)) return false;
  const partyId = String(G.partyId);
  if (String(rawMsg.partyId || '') !== partyId) return false;

  const sentAt = Number(rawMsg.sentAt) || 0;
  const joinedAt = Number(G.myJoinedPartyAt) || 0;
  // STRICT JOIN-TIME ISOLATION: reject any message sent before this player joined the party!
  if (joinedAt > 0 && sentAt < joinedAt) return false;

  const msgId = String(rawMsg.msgId || `pc_${rawMsg.senderId}_${sentAt}`);
  if (_seenMsgIds.has(msgId)) return false;

  const text = String(rawMsg.text || '').replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, MAX_MSG_LENGTH);
  if (!text) return false;

  _seenMsgIds.add(msgId);
  if (_seenMsgIds.size > 300) {
    const first = _seenMsgIds.values().next().value;
    if (first) _seenMsgIds.delete(first);
  }

  const msg = {
    msgId,
    partyId,
    senderId: String(rawMsg.senderId || ''),
    senderName: sanitizeEntityName(rawMsg.senderName || 'Đồng Đội', 'Đồng Đội', 28),
    isLeader: Boolean(rawMsg.isLeader || normId(rawMsg.senderId) === normId(G.partyLeaderId)),
    text,
    sentAt: sentAt || Date.now(),
  };

  _partyMessages.push(msg);
  if (_partyMessages.length > MAX_PARTY_MESSAGES) {
    _partyMessages.shift();
  }

  const selfId = getSelfId(G);
  const isFromSelf = isSelfEcho || (selfId && normId(msg.senderId) === normId(selfId));
  if (!_panelOpen && !isFromSelf) {
    _unreadCount = Math.min(99, _unreadCount + 1);
  }

  renderPartyChatControls(G);
  if (_panelOpen) {
    renderPartyChatPanel(G);
  }
  return true;
}

export function openPartyChatPanel(G) {
  if (!hasActiveParty(G)) return false;
  _panelOpen = true;
  _unreadCount = 0;
  renderPartyChatControls(G);
  renderPartyChatPanel(G);
  if (typeof document !== 'undefined') {
    const inp = document.getElementById('partyChatInput');
    if (inp && !isMobilePopupViewport()) {
      try { inp.focus(); } catch { /* ignore */ }
    }
  }
  return true;
}

export function closePartyChatPanel(G) {
  _panelOpen = false;
  if (typeof document !== 'undefined') {
    const panel = document.getElementById('partyChatPanel');
    if (panel) panel.hidden = true;
  }
  renderPartyChatControls(G);
}

export function togglePartyChatPanel(G) {
  if (!hasActiveParty(G)) return false;
  audio.playUI?.();
  if (_panelOpen) {
    closePartyChatPanel(G);
    return false;
  }
  return openPartyChatPanel(G);
}

export function renderPartyChatControls(G) {
  if (typeof document === 'undefined' || !G) return;
  let btn = document.getElementById('partyChatToggleBtn');
  if (!hasActiveParty(G)) {
    if (btn) btn.hidden = true;
    const panel = document.getElementById('partyChatPanel');
    if (panel) panel.hidden = true;
    return;
  }

  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'partyChatToggleBtn';
    btn.type = 'button';
    btn.className = 'party-chat-toggle-btn';
    btn.setAttribute('aria-label', 'Mở Chat Nhóm Tổ Đội');
    document.body.appendChild(btn);
  }

  btn.hidden = false;
  btn.classList.toggle('is-open', _panelOpen);
  btn.onclick = () => togglePartyChatPanel(G);

  const badgeHtml = _unreadCount > 0
    ? `<span class="party-chat-badge" id="partyChatBadge">${_unreadCount}</span>`
    : '';
  const count = G.partyMembers.length;
  const html = `<span>💬 Chat Nhóm</span><span class="party-chat-cnt">(${count}/5)</span>${badgeHtml}`;
  if (btn._lastHtml !== html) {
    replaceChildrenAtomic(btn, html);
    btn._lastHtml = html;
  }

  if (_panelOpen) {
    renderPartyChatPanel(G);
  }
}

export function renderPartyChatPanel(G) {
  if (typeof document === 'undefined' || !G) return;
  if (!hasActiveParty(G)) {
    clearAndHidePartyChat(G);
    return;
  }

  let panel = document.getElementById('partyChatPanel');
  if (!panel) {
    panel = document.createElement('section');
    panel.id = 'partyChatPanel';
    panel.className = 'party-chat-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat Nhóm Tổ Đội');
    panel.innerHTML = `
      <header class="party-chat-hdr">
        <div class="party-chat-title" id="partyChatTitle">💬 Chat Nhóm</div>
        <button type="button" class="party-chat-close" id="partyChatCloseBtn" aria-label="Đóng Chat Nhóm">✕</button>
      </header>
      <div class="party-chat-feed" id="partyChatFeed"></div>
      <div class="party-chat-input-row">
        <input type="text" id="partyChatInput" class="party-chat-input" maxlength="220" placeholder="Nhắn trong Tổ Đội..." autocomplete="off">
        <button type="button" id="partyChatSendBtn" class="party-chat-send">Gửi</button>
      </div>
    `;
    document.body.appendChild(panel);
  }

  panel.hidden = !_panelOpen;
  const titleEl = panel.querySelector('#partyChatTitle');
  const titleText = `💬 Chat Nhóm (${G.partyMembers.length}/5)`;
  if (titleEl && titleEl.textContent !== titleText) {
    titleEl.textContent = titleText;
  }

  const closeBtn = panel.querySelector('#partyChatCloseBtn');
  if (closeBtn) closeBtn.onclick = () => closePartyChatPanel(G);

  const inp = panel.querySelector('#partyChatInput');
  const sendBtn = panel.querySelector('#partyChatSendBtn');
  const doSend = () => {
    const val = inp ? inp.value : '';
    const res = sendPartyChatMessage(G, val);
    if (res.ok) {
      if (inp) inp.value = '';
    } else if (res.code !== 'EMPTY') {
      showToast(`⚠ ${res.error}`, 'error', 2400);
    }
  };
  if (sendBtn) sendBtn.onclick = doSend;
  if (inp) {
    inp.onkeydown = (ev) => {
      ev.stopPropagation();
      if (ev.key === 'Enter') {
        ev.preventDefault();
        doSend();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        closePartyChatPanel(G);
      }
    };
  }

  const feed = panel.querySelector('#partyChatFeed');
  if (!feed) return;
  const selfId = getSelfId(G);
  const sig = `${G.partyId}|${_partyMessages.length}|${_partyMessages[_partyMessages.length - 1]?.msgId || ''}`;
  if (sig === _lastFeedSig) return;
  _lastFeedSig = sig;

  if (_partyMessages.length === 0) {
    replaceChildrenAtomic(
      feed,
      '<div class="party-chat-empty">Kênh Chat Nhóm riêng biệt · Chỉ thành viên đang trong đội mới thấy tin nhắn.</div>',
    );
    return;
  }

  const rowsHtml = _partyMessages.map((m) => {
    const isMine = selfId && normId(m.senderId) === normId(selfId);
    const d = new Date(m.sentAt);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const crown = m.isLeader ? '<span class="pc-crown" title="Đội Trưởng">👑</span>' : '';
    return `<div class="party-chat-msg ${isMine ? 'is-mine' : ''}" data-pc-msgid="${escapeHtml(m.msgId)}">
      <div class="party-chat-msg-meta">
        <span class="party-chat-sender">${crown}${escapeHtml(m.senderName)}</span>
        <span class="party-chat-time">${hh}:${mm}</span>
      </div>
      <div class="party-chat-text">${escapeHtml(m.text)}</div>
    </div>`;
  }).join('');

  replaceChildrenAtomic(feed, rowsHtml);
  feed.scrollTop = feed.scrollHeight;
}
