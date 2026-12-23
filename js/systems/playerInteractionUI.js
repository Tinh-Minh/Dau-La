// Remote Player Context Menu, PK Mode Toggle, Duel / Party / Trade / Whisper / Friend UI
// Styled with the balanced sapphire-blue theme and compact mobile-friendly sizing.

import { openPage, closeAllPages } from '../core/uiManager.js';
import { broadcastGameEvent, getSelfPlayerId } from '../services/realtimeMultiplayer.js';
import { inCity } from '../config/worldData.js';

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openRemotePlayerMenu(G, rp) {
  if (!G || !G.P || !rp) return false;
  const selfId = getSelfPlayerId(G);
  const mySafe = !!(G.isSafe?.() || inCity(G.P.x, G.P.y));
  const pkBadge = rp.pkMode === 'pk'
    ? '<span style="color:#A31616;font-weight:800">● Chế độ PK</span>'
    : '<span style="color:#146630;font-weight:700">● Hòa Bình</span>';
  const hpPct = Math.max(0, Math.min(100, Math.round(((rp.hp || 0) / Math.max(1, rp.mhp || 1)) * 100)));

  const html = `
    <div style="display:flex;flex-direction:column;gap:8px;max-width:440px;margin:0 auto">
      <div class="ui-panel" style="padding:10px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div>
            <div style="font-size:15px;font-weight:800;color:#3B1E06">${esc(rp.name)}</div>
            <div style="font-size:11.5px;color:#4D391F">Lv.${rp.lv || 1} · ${esc(rp.realm || 'Phàm Nhân')} · ${esc(rp.soulName || 'Tán Tu')}</div>
            ${rp.sectName ? `<div style="font-size:11px;color:#104B8C;font-weight:700">Sơn môn: ${esc(rp.sectName)}</div>` : ''}
          </div>
          <div style="text-align:right;font-size:11px">
            <div>${pkBadge}</div>
            <div style="color:#875000;font-weight:700">ĐH: ${Number(rp.daoHanh || 0).toLocaleString('vi-VN')}</div>
          </div>
        </div>
        <div style="margin-top:6px;background:var(--popup-track-bg,#E2CE8A);border-radius:3px;height:10px;overflow:hidden;border:1px solid var(--popup-slot-border,#9E7B34)">
          <div style="height:100%;width:${hpPct}%;background:linear-gradient(90deg,#B32424,#1B7A3B)"></div>
        </div>
        <div style="font-size:10.5px;color:#4D391F;font-weight:700;text-align:right;margin-top:2px">HP: ${rp.hp || 0} / ${rp.mhp || 100}</div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px">
        <button type="button" class="ui-btn ui-btn-gold" data-rp-act="duel">⚔️ Mời Tỉ Thí (1v1)</button>
        <button type="button" class="ui-btn ui-btn-danger" data-rp-act="pk">${G.pkMode === 'pk' ? '🕊 Tắt PK Đỏ' : '💀 Bật PK Đỏ'}</button>
        <button type="button" class="ui-btn ui-btn-jade" data-rp-act="party">👥 Mời Tổ Đội</button>
        <button type="button" class="ui-btn ui-btn-sec" data-rp-act="trade">⚖️ Giao Dịch</button>
        <button type="button" class="ui-btn ui-btn-sec" data-rp-act="friend">🤝 Kết Bạn</button>
        <button type="button" class="ui-btn ui-btn-sec" data-rp-act="emote">👋 Vẫy Chào</button>
      </div>

      <div class="ui-panel" style="padding:8px">
        <div style="font-size:11px;font-weight:700;color:#3B1E06;margin-bottom:4px">💬 Nhắn mật cho ${esc(rp.name)}</div>
        <div style="display:flex;gap:6px">
          <input id="rpWhisperInput" class="ui-input" placeholder="Nhập lời nhắn..." maxlength="120" style="flex:1">
          <button type="button" class="ui-btn ui-btn-gold" data-rp-act="whisper">Gửi</button>
        </div>
      </div>

      ${mySafe ? '<div style="font-size:10.5px;color:#104B8C;font-weight:700;text-align:center">ℹ Đang trong vùng an toàn (thành): chỉ có thể Tỉ Thí 1v1, không PK Đỏ.</div>' : ''}
    </div>
  `;

  openPage(G, {
    id: 'remotePlayerMenu',
    title: `Tương tác: ${rp.name}`,
    icon: '👤',
    theme: 'ink',
    bodyHtml: html,
    onBind: (body) => {
      body.querySelectorAll('[data-rp-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-rp-act');
          if (act === 'duel') {
            broadcastGameEvent('pk_duel_req', {
              fromId: selfId,
              fromName: G.P.name,
              fromLv: G.P.lv,
              toId: rp.id,
            });
            G.say(`⚔️ Đã gửi lời mời Tỉ Thí đến ${rp.name}!`, 3.5);
            closeAllPages(G);
          } else if (act === 'pk') {
            G.pkMode = G.pkMode === 'pk' ? 'peace' : 'pk';
            G.say(G.pkMode === 'pk' ? '💀 Đã BẬT chế độ PK Đỏ! (Chỉ đánh được ngoài thành)' : '🕊 Đã chuyển về chế độ Hòa Bình.', 3.5);
            closeAllPages(G);
          } else if (act === 'party') {
            broadcastGameEvent('party_req', {
              fromId: selfId,
              fromName: G.P.name,
              fromLv: G.P.lv,
              toId: rp.id,
            });
            G.say(`👥 Đã gửi lời mời Tổ Đội đến ${rp.name}!`, 3.5);
            closeAllPages(G);
          } else if (act === 'trade') {
            broadcastGameEvent('trade_req', {
              fromId: selfId,
              fromName: G.P.name,
              toId: rp.id,
            });
            G.say(`⚖️ Đã gửi yêu cầu Giao Dịch đến ${rp.name}!`, 3.5);
            if (typeof G.openMarket === 'function') G.openMarket('direct');
            else closeAllPages(G);
          } else if (act === 'friend') {
            if (!Array.isArray(G.P.friends)) G.P.friends = [];
            if (!G.P.friends.some((f) => f.id === rp.id)) {
              G.P.friends.push({ id: rp.id, name: rp.name, addedAt: Date.now() });
              G.autoSave?.();
            }
            broadcastGameEvent('friend_req', {
              fromId: selfId,
              fromName: G.P.name,
              toId: rp.id,
            });
            G.say(`🤝 Đã kết bạn với ${rp.name}!`, 3.5);
            closeAllPages(G);
          } else if (act === 'emote') {
            broadcastGameEvent('emote', {
              fromId: selfId,
              fromName: G.P.name,
              text: '👋 Chào đạo hữu!',
            });
            if (G.FX) G.FX.push({ k: 't', x: G.P.x, y: G.P.y - 44, txt: '👋 Chào đạo hữu!', c: '#fde68a', life: 2.0, m: 2.0 });
            closeAllPages(G);
          } else if (act === 'whisper') {
            const inp = body.querySelector('#rpWhisperInput');
            const txt = (inp?.value || '').trim();
            if (!txt) {
              G.say('Hãy nhập nội dung lời nhắn!', 2);
              return;
            }
            broadcastGameEvent('whisper', {
              fromId: selfId,
              fromName: G.P.name,
              toId: rp.id,
              text: txt,
            });
            G.say(`💬 [Mật → ${rp.name}]: ${txt}`, 3.5);
            closeAllPages(G);
          }
        });
      });
    },
  });
  return true;
}

export function openIncomingDuelPrompt(G, payload) {
  const selfId = getSelfPlayerId(G);
  openPage(G, {
    id: 'incomingDuel',
    title: 'Lời mời Tỉ Thí 1v1',
    icon: '⚔️',
    theme: 'ink',
    bodyHtml: `
      <div style="text-align:center;display:flex;flex-direction:column;gap:10px;padding:12px">
        <div style="font-size:14px;color:#1D1409"><b>${esc(payload.fromName)}</b> (Lv.${payload.fromLv || 1}) muốn Tỉ Thí với bạn!</div>
        <div style="font-size:11.5px;color:#4D391F">Thua trận Tỉ Thí không rớt đồ, không mất tu vi.</div>
        <div style="display:flex;gap:8px;justify-content:center">
          <button type="button" class="ui-btn ui-btn-gold" id="duelAcceptBtn">⚔️ Nhận lời</button>
          <button type="button" class="ui-btn ui-btn-sec" id="duelDeclineBtn">Từ chối</button>
        </div>
      </div>
    `,
    onBind: (body) => {
      body.querySelector('#duelAcceptBtn')?.addEventListener('click', () => {
        G.activeDuel = {
          targetId: payload.fromId,
          targetName: payload.fromName,
          startedAt: Date.now(),
        };
        broadcastGameEvent('pk_duel_reply', {
          fromId: selfId,
          fromName: G.P.name,
          toId: payload.fromId,
          accepted: true,
        });
        G.say(`⚔️ Bắt đầu Tỉ Thí với ${payload.fromName}!`, 4);
        closeAllPages(G);
      });
      body.querySelector('#duelDeclineBtn')?.addEventListener('click', () => {
        broadcastGameEvent('pk_duel_reply', {
          fromId: selfId,
          fromName: G.P.name,
          toId: payload.fromId,
          accepted: false,
        });
        closeAllPages(G);
      });
    },
  });
}

export function openIncomingPartyPrompt(G, payload) {
  const selfId = getSelfPlayerId(G);
  openPage(G, {
    id: 'incomingParty',
    title: 'Lời mời Tổ Đội',
    icon: '👥',
    theme: 'ink',
    bodyHtml: `
      <div style="text-align:center;display:flex;flex-direction:column;gap:10px;padding:12px">
        <div style="font-size:14px;color:#1D1409"><b>${esc(payload.fromName)}</b> (Lv.${payload.fromLv || 1}) mời bạn vào Tổ Đội!</div>
        <div style="display:flex;gap:8px;justify-content:center">
          <button type="button" class="ui-btn ui-btn-jade" id="partyAcceptBtn">Đồng ý</button>
          <button type="button" class="ui-btn ui-btn-sec" id="partyDeclineBtn">Từ chối</button>
        </div>
      </div>
    `,
    onBind: (body) => {
      body.querySelector('#partyAcceptBtn')?.addEventListener('click', () => {
        if (!Array.isArray(G.partyMembers)) G.partyMembers = [];
        if (!G.partyMembers.some((m) => m.id === payload.fromId)) {
          G.partyMembers.push({ id: payload.fromId, name: payload.fromName });
        }
        broadcastGameEvent('party_reply', {
          fromId: selfId,
          fromName: G.P.name,
          toId: payload.fromId,
          accepted: true,
        });
        G.say(`👥 Đã gia nhập tổ đội của ${payload.fromName}!`, 4);
        closeAllPages(G);
      });
      body.querySelector('#partyDeclineBtn')?.addEventListener('click', () => {
        broadcastGameEvent('party_reply', {
          fromId: selfId,
          fromName: G.P.name,
          toId: payload.fromId,
          accepted: false,
        });
        closeAllPages(G);
      });
    },
  });
}

