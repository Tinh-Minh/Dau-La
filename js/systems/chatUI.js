// Collapsible World Chat HUD + Full-Page Chat (Thế Giới / Mua Bán / Hệ Thống / Cá Nhân 1-1)
// - Public / Trade / System channels are session-only (clean on every login / F5).
// - Private 1-1 DM channel (A <-> B) persists permanently on Supabase Cloud with live unread badge!

import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
import { chatService } from '../services/chatService.js';
import { privateChatService } from '../services/privateChatService.js';
import { marketService } from '../services/marketService.js';
import { getPartyChatState, sendPartyChatMessage } from './partyChatSystem.js';
import { openDungeon100Lobby } from './dungeonUI.js';
import { MAX_BAG, ITEM_COLORS, getMarketPrice, addItemToBag, syncFurnaceOwnershipOnReceive } from '../config/items.js';
import { audio } from '../core/audio.js';
import { openPage, showToast, getPageNavToken, bumpPageNavToken, isMobilePopupViewport, replaceChildrenAtomic } from '../core/uiManager.js';

let activeFullChatRefresh = null;

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function collectCandidatePartners(G) {
  const selfId = String(G?.user?.id || '').toLowerCase();
  const map = new Map(); // lowerId -> { id, name, source }
  for (const th of privateChatService.listThreads()) {
    const k = String(th.partnerId || '').toLowerCase();
    if (!k || k === selfId) continue;
    map.set(k, { id: th.partnerId, name: th.partnerName, source: 'Đã nhắn', unread: th.unreadCount, lastContent: th.lastContent });
  }
  for (const fr of (G?.P?.friends || [])) {
    const k = String(fr.id || '').toLowerCase();
    if (!k || k === selfId || map.has(k)) continue;
    map.set(k, { id: fr.id, name: fr.name || fr.id, source: 'Bạn bè', unread: 0 });
  }
  for (const rp of (G?.remotePlayers?.values() || [])) {
    const k = String(rp.id || '').toLowerCase();
    if (!k || k === selfId || map.has(k)) continue;
    map.set(k, { id: rp.id, name: rp.name || rp.id, source: 'Gần đây', unread: 0 });
  }
  return [...map.values()];
}

export function openFullChatPage(G, initialChannel = 'world', initialPartner = null) {
  if (!G || !G.P || G.D) return;
  let activeChannel = ['world', 'trade', 'system', 'private'].includes(initialChannel) ? initialChannel : 'world';
  let activePartnerId = initialPartner?.id || '';
  let activePartnerName = initialPartner?.name || '';
  let searchQ = '';
  let lastFullFeedSig = '';

  const buildPublicFeedHtml = (msgs, uid) => {
    const q = searchQ.toLowerCase();
    const filtered = q
      ? msgs.filter((m) =>
          (m.sender || '').toLowerCase().includes(q)
          || (m.text || '').toLowerCase().includes(q)
          || (m.itemCard && (m.itemCard.itemName || '').toLowerCase().includes(q)))
      : msgs;

    if (!filtered.length) {
      return {
        sig: `${activeChannel}|${q}|0`,
        html: `<div class="ui-inspector-empty">Chưa có tin nhắn nào trong phiên hiện tại${q ? ` khớp "${escapeHtml(searchQ)}"` : ''}.</div>`,
      };
    }
    const tail = filtered.slice(-80);
    const sig = `${activeChannel}|${q}|${tail.length}|${tail[tail.length - 1]?.id || ''}`;
    const html = tail.map((m) => {
      const tStr = new Date(m.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      let cardHtml = '';
      if (m.itemCard) {
        const c = m.itemCard;
        const col = ITEM_COLORS[c.tier || 0] || '#875000';
        const isMine = m.senderId === uid;
        cardHtml = `<div class="ui-city-item" style="margin-top:6px;border-left:3px solid ${col};background:#F3E7C9">
          <div class="ui-city-info">
            <div class="ui-city-name" style="color:${col}">[${escapeHtml(c.itemName)}${c.enh ? ` +${c.enh}` : ''}]</div>
            <div class="ui-city-sub">Giá rao: <b style="color:#9A6300">${(c.price || 0).toLocaleString('vi-VN')} Linh Thạch Hạ Phẩm</b></div>
          </div>
          ${isMine
            ? '<span style="font-size:11.5px;color:#524331">Của bạn</span>'
            : `<button type="button" data-fchatbuy="${c.listingId}" class="ui-btn ui-btn-xs ui-btn-gold">Mua ngay</button>`}
        </div>`;
      }
      const cls = m.channel === 'system' ? 'sys' : m.channel === 'trade' ? 'trd' : '';
      const isNewDg = m.kind === 'dungeon_new_open';
      const dgBtnHtml = m.dungeonId
        ? `<div style="margin-top:5px"><button type="button" data-open-dungeon-id="${escapeHtml(m.dungeonId)}" class="ui-btn ui-btn-xs ${isNewDg ? 'ui-btn-gold' : 'ui-btn-jade'}" style="font-weight:800">🌀 Xem / Vào Bí Cảnh</button></div>`
        : '';
      const canDm = m.senderId && m.senderId !== uid && m.senderId !== 'system' && m.senderId !== 'guest';
      const senderBtn = canDm
        ? `<button type="button" data-dm-pick-id="${escapeHtml(m.senderId)}" data-dm-pick-name="${escapeHtml(m.sender)}" title="Nhắn tin riêng 1-1" style="background:none;border:none;padding:0;cursor:pointer;font-weight:800;color:#7C1D12;text-decoration:underline">${escapeHtml(m.sender)} 💌</button>`
        : `<b style="color:${m.channel === 'system' ? '#7C1D12' : m.channel === 'trade' ? '#104B8C' : '#3B1E06'}">${escapeHtml(m.sender)}</b>`;
      const rowBg = isNewDg ? 'background:#FDEEC2;border-left:3.5px solid #9B1C1C;' : (m.dungeonId ? 'background:#FFFDF4;border-left:3px solid #7A4E12;' : '');
      return `<div class="ui-chat-msg ${cls}" data-msgid="${escapeHtml(m.id || '')}" ${m.dungeonId ? `data-dg-card="${escapeHtml(m.dungeonId)}"` : ''} style="${rowBg}">
        <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;color:#4D391F;margin-bottom:2px">
          ${senderBtn}
          <span>[${tStr}]</span>
        </div>
        <div style="font-size:13px;line-height:1.45;color:#1D1409;font-weight:${isNewDg ? '700' : '500'}">${escapeHtml(m.text)}</div>
        ${dgBtnHtml}
        ${cardHtml}
      </div>`;
    }).join('');
    return { sig, html };
  };

  const buildPrivateFeedHtml = (msgs, uid) => {
    if (!activePartnerId) {
      return {
        sig: 'dm|none',
        html: `<div class="ui-inspector-empty">Chọn một đạo hữu bên phải (hoặc nhập ID/Tên) để trò chuyện riêng 1-1. Lịch sử cá nhân được lưu giữ vĩnh viễn!</div>`,
      };
    }
    if (!msgs.length) {
      return {
        sig: `dm|${activePartnerId}|0`,
        html: `<div class="ui-inspector-empty">Chưa có tin nhắn riêng nào với <b>${escapeHtml(activePartnerName || activePartnerId)}</b>. Hãy gửi lời chào đầu tiên!</div>`,
      };
    }
    const sig = `dm|${activePartnerId}|${msgs.length}|${msgs[msgs.length - 1]?.id || ''}`;
    const html = msgs.map((m) => {
      const isMine = String(m.senderId).toLowerCase() === String(uid).toLowerCase();
      const tStr = new Date(m.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      return `<div class="ui-chat-msg" data-dmid="${escapeHtml(m.id)}" style="background:${isMine ? '#F7ECC2' : '#FFFDF4'};border-left:3px solid ${isMine ? '#7A4E12' : '#104B8C'}">
        <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;color:#4D391F;margin-bottom:2px">
          <b style="color:${isMine ? '#7C1D12' : '#104B8C'}">${isMine ? 'Bạn' : escapeHtml(m.senderName)}</b>
          <span>[${tStr}]</span>
        </div>
        <div style="font-size:13px;line-height:1.45;color:#1D1409">${escapeHtml(m.content)}</div>
      </div>`;
    }).join('');
    return { sig, html };
  };

  const render = async () => {
    const navTok = bumpPageNavToken();
    const uid = G.user && G.user.id ? G.user.id : '';
    if (activeChannel === 'system') chatService.markSystemNoticesRead?.();
    const unreadTotal = privateChatService.getUnreadCount();
    const sysUnread = chatService.getUnreadSystemCount ? chatService.getUnreadSystemCount() : 0;

    let bodyHtml = '';
    if (activeChannel === 'private') {
      const candidates = collectCandidatePartners(G);
      if (!activePartnerId && candidates.length > 0) {
        activePartnerId = candidates[0].id;
        activePartnerName = candidates[0].name;
      }
      const dmMsgs = activePartnerId ? await privateChatService.getHistory(G, activePartnerId) : [];
      if (getPageNavToken() !== navTok) return;
      if (activePartnerId) await privateChatService.markRead(G, activePartnerId);
      const built = buildPrivateFeedHtml(dmMsgs, uid);
      lastFullFeedSig = built.sig;

      const threadsHtml = candidates.length
        ? candidates.map((c) => {
            const act = String(c.id).toLowerCase() === String(activePartnerId).toLowerCase();
            return `<div class="ui-city-item" style="cursor:pointer;background:${act ? '#F5E5A4' : '#FFFDF4'};border-left:3px solid ${act ? '#7A4E12' : '#C29F52'}" data-dm-select-id="${escapeHtml(c.id)}" data-dm-select-name="${escapeHtml(c.name)}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:#3B1E06">${escapeHtml(c.name)} ${c.unread > 0 ? `<span style="padding:1px 6px;border-radius:10px;background:#A31616;color:#FFFFFF;font-size:10px">${c.unread}</span>` : ''}</div>
                <div class="ui-city-sub" style="color:#4D391F">${escapeHtml(c.lastContent || c.source)}</div>
              </div>
              <button type="button" class="ui-btn ui-btn-xs ${act ? 'ui-btn-gold' : 'ui-btn-sec'}" data-dm-pick-id="${escapeHtml(c.id)}" data-dm-pick-name="${escapeHtml(c.name)}">Nhắn</button>
            </div>`;
          }).join('')
        : `<div class="ui-inspector-empty">Chưa có cuộc trò chuyện riêng nào. Hãy bấm vào tên người chơi ở Chat Thế Giới hoặc nhập mã/tên người chơi ở trên!</div>`;

      bodyHtml = `
        <div class="ui-grid-2-wide">
          <section class="ui-panel" style="min-height:0">
            <div class="ui-panel-title" style="margin-bottom:4px">
              💌 Hội Thoại 1-1: ${activePartnerId ? `<b style="color:#7C1D12">${escapeHtml(activePartnerName || activePartnerId)}</b>` : 'Chưa chọn người nhận'}
              <span style="font-size:11px;font-weight:600;color:#146630;margin-left:8px">☁️ Lưu giữ vĩnh viễn</span>
            </div>
            <div id="fcFeed" class="ui-chat-feed" style="flex:1;min-height:0">${built.html}</div>
            <div class="ui-chat-composer">
              <input id="fcDmInput" class="ui-input" maxlength="240" placeholder="${activePartnerId ? `Nhắn riêng cho ${escapeHtml(activePartnerName || activePartnerId)}...` : 'Hãy chọn người nhận bên phải trước...'}" ${activePartnerId ? '' : 'disabled'} style="flex:1">
              <button type="button" data-act="fc_dm_send" class="ui-btn ui-btn-gold" ${activePartnerId ? '' : 'disabled'}>Gửi Riêng</button>
            </div>
          </section>

          <section class="ui-panel" style="min-height:0">
            <div class="ui-panel-title">👥 Hội Thoại & Bạn Bè (${candidates.length})</div>
            <div style="display:flex;gap:6px;margin-bottom:8px">
              <input id="fcNewDmPartner" class="ui-input" placeholder="Nhập ID tài khoản / tên..." style="flex:1;font-size:12px">
              <button type="button" data-act="fc_dm_start" class="ui-btn ui-btn-xs ui-btn-jade">Mở</button>
            </div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:7px">
              ${threadsHtml}
            </div>
          </section>
        </div>
      `;
    } else {
      const msgs = await chatService.getMessages(activeChannel);
      if (getPageNavToken() !== navTok) return;
      const built = buildPublicFeedHtml(msgs, uid);
      lastFullFeedSig = built.sig;

      const attachHtml = !G.P.bag.length
        ? `<div class="ui-inspector-empty">Túi đồ đang trống — không có vật phẩm để rao bán.</div>`
        : G.P.bag.map((it, i) => {
            const ref = getMarketPrice(it) * (it.stack || 1);
            const col = ITEM_COLORS[it.t || 0] || '#3B3328';
            return `<div class="ui-city-item" style="border-left:3px solid ${col}">
              <div class="ui-city-info">
                <div class="ui-city-name" style="color:${col}">${escapeHtml(it.n)}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
                <div class="ui-city-sub">TT gợi ý: ${ref} Linh Thạch Hạ Phẩm</div>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                <input type="number" min="1" value="${ref}" id="fc_p_${i}" class="ui-input" style="width:72px;padding:4px 6px;font-size:12px;text-align:right">
                <button type="button" data-fpostitem="${i}" class="ui-btn ui-btn-xs ui-btn-jade">Rao</button>
              </div>
            </div>`;
          }).join('');

      const isMob = isMobilePopupViewport();
      if (isMob && activeChannel !== 'trade') {
        bodyHtml = `
          <section class="ui-panel" style="min-height:0;height:100%">
            <div id="fcFeed" class="ui-chat-feed" style="flex:1;min-height:0">${built.html}</div>
            ${activeChannel !== 'system' ? `
              <div class="ui-chat-composer">
                <input id="fcInput" class="ui-input" maxlength="140" placeholder="Nhập tin nhắn..." style="flex:1">
                <button type="button" data-act="fc_send" class="ui-btn ui-btn-gold">Gửi</button>
              </div>
            ` : ''}
          </section>
        `;
      } else {
      bodyHtml = `
        <div class="ui-grid-2-wide">
          <section class="ui-panel" style="min-height:0">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap" class="mob-hide">
              <input id="fcSearch" class="ui-input" placeholder="Tìm tin nhắn trong phiên..." value="${escapeHtml(searchQ)}" style="flex:1;min-width:160px">
              <button type="button" data-act="fc_search" class="ui-btn ui-btn-xs ui-btn-gold">Tìm</button>
              ${searchQ ? '<button type="button" data-act="fc_clear" class="ui-btn ui-btn-xs ui-btn-sec">Xóa lọc</button>' : ''}
            </div>
            <div id="fcFeed" class="ui-chat-feed" style="flex:1;min-height:0">${built.html}</div>
            <div class="ui-chat-composer">
              <input id="fcInput" class="ui-input" maxlength="140" placeholder="${activeChannel === 'system' ? 'Kênh Hệ Thống chỉ đọc — gửi tin sẽ đăng sang Thế Giới...' : 'Nhập tin nhắn gửi kênh hiện tại...'}" style="flex:1">
              <button type="button" data-act="fc_send" class="ui-btn ui-btn-gold">Gửi</button>
            </div>
          </section>

          <section class="ui-panel" style="min-height:0">
            <div class="ui-panel-title">🎒 Đính Kèm & Rao Bán Từ Túi (${G.P.bag.length})</div>
            <div class="mob-hide" style="font-size:11.5px;color:#4D391F;margin-bottom:4px">
              Tin công khai tự làm sạch mỗi lần đăng nhập lại · Bấm vào tên người chơi để nhắn <b>Cá Nhân 1-1</b> (lưu vĩnh viễn).
            </div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
              ${attachHtml}
            </div>
          </section>
        </div>
      `;
      }
    }

    openPage(G, {
      id: 'full_chat',
      icon: '💬',
      title: 'Kênh Chat Đại Lục & Tin Nhắn Cá Nhân',
      mobileTitle: 'Chat',
      subtitle: activeChannel === 'private'
        ? 'Tin Nhắn Cá Nhân (1-1) — Lưu giữ vĩnh viễn giữa 2 người chơi'
        : activeChannel === 'world'
          ? 'Kênh Thế Giới — Chỉ hiện tin trong phiên chơi hiện tại'
          : activeChannel === 'trade'
            ? 'Kênh Mua Bán — Thẻ vật phẩm mua trực tiếp'
            : 'Kênh Hệ Thống — Thông báo trong phiên chơi hiện tại',
      theme: 'ink',
      tabs: [
        { id: 'world', icon: '🌍', label: 'Thế Giới' },
        { id: 'trade', icon: '💰', label: 'Mua Bán' },
        { id: 'system', icon: '📢', label: sysUnread > 0 ? `Hệ Thống (${sysUnread})` : 'Hệ Thống' },
        { id: 'private', icon: '💌', label: unreadTotal > 0 ? `Cá Nhân (${unreadTotal})` : 'Cá Nhân' },
      ],
      activeTab: activeChannel,
      onTab: (tabId) => {
        activeChannel = tabId;
        render();
      },
      onClose: () => {
        activeFullChatRefresh = null;
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Nhấn <b>Enter</b> để gửi nhanh · Kênh công khai tự sạch khi vào lại, <b>Cá Nhân 1-1</b> lưu vĩnh viễn</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const feedEl = pageEl.querySelector('#fcFeed');
        if (feedEl) feedEl.scrollTop = feedEl.scrollHeight;

        activeFullChatRefresh = async (useSnapshotOnly = false) => {
          const liveFeed = pageEl.querySelector('#fcFeed');
          if (!liveFeed) return;
          const uidNow = G.user ? G.user.id : '';
          if (activeChannel === 'private') {
            if (!activePartnerId) return;
            const dmMsgs = await privateChatService.getHistory(G, activePartnerId);
            const built = buildPrivateFeedHtml(dmMsgs, uidNow);
            if (built.sig === lastFullFeedSig) return;
            lastFullFeedSig = built.sig;
            liveFeed.innerHTML = built.html;
            liveFeed.scrollTop = liveFeed.scrollHeight;
            return;
          }
          const msgs = useSnapshotOnly && typeof chatService.getSnapshot === 'function'
            ? chatService.getSnapshot(activeChannel)
            : await chatService.getMessages(activeChannel);
          const built = buildPublicFeedHtml(msgs, uidNow);
          if (built.sig === lastFullFeedSig) return;
          lastFullFeedSig = built.sig;
          liveFeed.innerHTML = built.html;
          liveFeed.scrollTop = liveFeed.scrollHeight;
        };

        const sendFull = async () => {
          const inp = pageEl.querySelector('#fcInput');
          if (!inp) return;
          const text = inp.value.trim();
          if (!text) return;
          const myUid = G.user ? G.user.id : '';
          const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
          const ch = activeChannel === 'system' ? 'world' : activeChannel;
          const postRes = await chatService.postMessage({ channel: ch, senderId: myUid, sender: myName, text });
          if (postRes && postRes.ok === false) {
            showToast(`⚠ ${postRes.error || 'Tin nhắn không hợp lệ.'}`, 'error', 3000);
            return;
          }
          inp.value = '';
          if (activeChannel === 'system') activeChannel = 'world';
          if (G.refreshChat) G.refreshChat();
          else render();
        };

        const sendDm = async () => {
          const inp = pageEl.querySelector('#fcDmInput');
          if (!inp || !activePartnerId) return;
          const content = inp.value.trim();
          if (!content) return;
          const res = await privateChatService.sendMessage(G, {
            receiverUserId: activePartnerId,
            receiverName: activePartnerName || activePartnerId,
            content,
          });
          if (!res.ok) {
            showToast(`⚠ ${res.error || 'Không gửi được tin nhắn riêng.'}`, 'error', 3000);
            return;
          }
          inp.value = '';
          if (G.refreshChat) G.refreshChat(true);
          render();
        };

        const inpEl = pageEl.querySelector('#fcInput');
        if (inpEl) {
          inpEl.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); sendFull(); }
          });
        }
        const dmInpEl = pageEl.querySelector('#fcDmInput');
        if (dmInpEl) {
          dmInpEl.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); sendDm(); }
          });
        }
        const srchEl = pageEl.querySelector('#fcSearch');
        if (srchEl) {
          srchEl.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              searchQ = srchEl.value.trim();
              render();
            }
          });
        }

        pageEl.onclick = async (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uiClose || b.dataset.uiBack || b.dataset.uitab || b.dataset.pageClose) return;
          audio.playUI();

          if (b.dataset.openDungeonId) {
            openDungeon100Lobby(G, 'open', b.dataset.openDungeonId);
            return;
          }
          if (b.dataset.dmPickId) {
            activePartnerId = b.dataset.dmPickId;
            activePartnerName = b.dataset.dmPickName || b.dataset.dmPickId;
            activeChannel = 'private';
            render();
            return;
          }
          if (b.dataset.act === 'fc_dm_start') {
            const raw = (pageEl.querySelector('#fcNewDmPartner')?.value || '').trim();
            if (!raw) return;
            activePartnerId = raw;
            activePartnerName = raw;
            render();
            return;
          }
          if (b.dataset.act === 'fc_dm_send') {
            await sendDm();
            return;
          }
          if (b.dataset.act === 'fc_send') {
            await sendFull();
            return;
          }
          if (b.dataset.act === 'fc_search') {
            searchQ = (pageEl.querySelector('#fcSearch')?.value || '').trim();
            render();
            return;
          }
          if (b.dataset.act === 'fc_clear') {
            searchQ = '';
            render();
            return;
          }
          if (b.dataset.fpostitem != null) {
            const idx = +b.dataset.fpostitem;
            const it = G.P.bag[idx];
            if (!it) return;
            if (it.kind === 'furnace' && it.furnaceId) {
              const holder = findAnyFurnaceHolder(G.P, it.furnaceId);
              if (holder) {
                showToast(`🔒 Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi rao bán.`, 'error', 3800);
                return;
              }
            }
            const price = Math.max(1, parseInt(pageEl.querySelector(`#fc_p_${idx}`)?.value, 10) || getMarketPrice(it));
            const myUid = G.user ? G.user.id : '';
            const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
            const res = await marketService.createListing({ sellerId: myUid, sellerName: myName, item: it, price });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3200); return; }
            G.P.bag.splice(idx, 1);
            if (it.kind === 'furnace' && it.furnaceId) detachFurnaceOwnership(G.P, it.furnaceId);
            activeChannel = 'trade';
            await chatService.postMessage({
              channel: 'trade',
              senderId: myUid,
              sender: myName,
              text: `Rao bán [${it.n}] giá ${price} Linh Thạch Hạ Phẩm!`,
              itemCard: { listingId: res.listing.id, itemName: it.n, tier: it.t || 0, enh: it.enh || 0, price, slot: it.s },
            });
            showToast(`📤 Đã rao bán [${it.n}] (${price} Linh Thạch Hạ Phẩm) lên kênh Mua Bán!`, 'success', 3500);
            G.autoSave();
            if (G.refreshChat) G.refreshChat();
            else render();
            return;
          }
          if (b.dataset.fchatbuy) {
            if (G.P.bag.length >= MAX_BAG) {
              showToast(`⚠ Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})!`, 'error', 3500);
              return;
            }
            const myUid = G.user ? G.user.id : '';
            const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
            const res = await marketService.buyListing({ listingId: b.dataset.fchatbuy, buyerId: myUid, buyerName: myName, buyerGold: G.P.gold });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3500); return; }
            if (res.serverGold != null) G.P.gold = Number(res.serverGold);
            else G.P.gold -= res.price;
            if (!addItemToBag(G.P, res.item)) G.P.bag.push(res.item);
            syncFurnaceOwnershipOnReceive(G.P, res.item);
            audio.playPickup();
            showToast(`✅ Đã mua [${res.item.n}] giá ${res.price} Linh Thạch Hạ Phẩm!`, 'success', 3800);
            G.say(`✅ Đã mua [${res.item.n}] từ kênh Chat giá ${res.price} Linh Thạch Hạ Phẩm!`, 4.5);
            G.autoSave();
            if (G.refreshChat) G.refreshChat();
            else render();
          }
        };
      },
    });
  };

  render();
}

const CHANNEL_TAG_META = {
  world: { label: 'Thế Giới', cls: 'ch-world' },
  party: { label: 'Nhóm', cls: 'ch-party' },
  sect: { label: 'Sơn Môn', cls: 'ch-sect' },
  nearby: { label: 'Lân Cận', cls: 'ch-nearby' },
  trade: { label: 'Mua Bán', cls: 'ch-trade' },
  system: { label: 'Hệ Thống', cls: 'ch-system' },
  private: { label: 'Riêng', cls: 'ch-private' },
};

export function initWorldChatUI(G) {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('worldChat');
  if (!box) return;

  // Fresh v2 HUD state key (`pc_hud_state_v2`) -> PC Floating Chat starts OPEN by default on v2.14.6!
  const readHudV2 = () => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('pc_hud_state_v2') : null;
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  };
  const writeHudV2 = (patch) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem('pc_hud_state_v2', JSON.stringify({ ...readHudV2(), ...patch }));
    } catch { /* ignore */ }
  };
  const savedHud = readHudV2();
  const isWidePc = typeof window !== 'undefined' && window.innerWidth >= 1024 && G.controlMode !== 'mobile';

  let activeChannel = 'world'; // 'all' | 'world' | 'party' | 'sect' | 'nearby' | 'trade' | 'system' | 'private'
  let sendChannel = 'world';
  let miniPartnerId = '';
  let miniPartnerName = '';
  let collapsed = isWidePc ? (savedHud.chatCollapsed === true) : false;
  let attachOpen = false;
  let heightIdx = Number.isInteger(savedHud.chatHeightIdx) ? savedHud.chatHeightIdx : 1; // 0: sm (130px), 1: md (188px), 2: lg (280px)
  let alphaIdx = Number.isInteger(savedHud.chatAlphaIdx) ? savedHud.chatAlphaIdx : 0;   // 0: default translucent, 1: ghost, 2: solid
  const localExtraMsgs = []; // session-only local feed for sect / nearby echo

  // Explicitly sync initial open/collapsed state on DOM so stale markup/classes NEVER keep PC chat closed!
  box.classList.toggle('collapsed', collapsed);
  box.classList.toggle('pc-chat-h-sm', heightIdx === 0);
  box.classList.toggle('pc-chat-h-lg', heightIdx === 2);
  box.classList.toggle('pc-chat-ghost', alphaIdx === 1);
  box.classList.toggle('pc-chat-solid', alphaIdx === 2);
  const initToggleBtn = box.querySelector('#chatToggleBtn');
  if (initToggleBtn) initToggleBtn.textContent = collapsed ? '💬 Chat' : '—';

  const listEl = box.querySelector('#chatMessages');
  const inpEl = box.querySelector('#chatInput');
  const selEl = box.querySelector('#pcChatChannelSelect');
  const attachBox = box.querySelector('#chatAttachBox');
  const dmDot = box.querySelector('#chatDmDot');
  const sysDot = box.querySelector('#chatSysDot');

  let lastRenderedSig = '';

  function isNearBottom(el) {
    if (!el) return true;
    return (el.scrollHeight - el.scrollTop - el.clientHeight) <= 28;
  }

  function syncChannelUi() {
    box.querySelectorAll('[data-ch]').forEach((x) => {
      x.classList.toggle('active', x.dataset.ch === activeChannel);
    });
    if (selEl && selEl.value !== sendChannel) {
      selEl.value = sendChannel;
    }
  }

  function formatChannelTag(ch) {
    const meta = CHANNEL_TAG_META[ch] || CHANNEL_TAG_META.world;
    return `<span class="chat-tag ${meta.cls}">[${meta.label}]</span>`;
  }

  function syncDmUnreadDot() {
    if (dmDot) {
      const cnt = privateChatService.getUnreadCount();
      dmDot.style.display = cnt > 0 ? 'inline-block' : 'none';
    }
    if (sysDot) {
      if (activeChannel === 'system') chatService.markSystemNoticesRead?.();
      const sCnt = chatService.getUnreadSystemCount ? chatService.getUnreadSystemCount() : 0;
      sysDot.style.display = (sCnt > 0 && activeChannel !== 'system') ? 'inline-block' : 'none';
    }
  }

  function renderUnifiedLine(m, uid) {
    const tStr = new Date(m.ts || Date.now()).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const chKey = m.channel || 'world';
    const tagHtml = formatChannelTag(chKey);
    let cardHtml = '';
    if (m.itemCard) {
      const c = m.itemCard;
      const col = ITEM_COLORS[c.tier || 0] || '#ffd740';
      const isMine = m.senderId === uid;
      cardHtml = `<div class="chat-item-card" style="border-color:${col}">
        <span style="color:${col};font-weight:700">[${escapeHtml(c.itemName)}${c.enh ? ` +${c.enh}` : ''}]</span>
        <span class="cic-price">${c.price} Linh Thạch Hạ Phẩm</span>
        ${isMine ? '<span class="cic-own">Của bạn</span>' : `<button data-chatbuy="${c.listingId}" class="btn-mini">Mua ngay</button>`}
      </div>`;
    }
    const cls = chKey === 'system' ? 'chat-sys' : chKey === 'trade' ? 'chat-trd' : '';
    const canDm = m.senderId && m.senderId !== uid && m.senderId !== 'system' && m.senderId !== 'guest';
    const senderEl = canDm
      ? `<button type="button" data-mini-dm-id="${escapeHtml(m.senderId)}" data-mini-dm-name="${escapeHtml(m.sender)}" style="background:none;border:none;padding:0;color:#ffe082;font-weight:800;cursor:pointer;text-decoration:underline">${escapeHtml(m.sender)}:</button>`
      : `<b>${escapeHtml(m.sender)}:</b>`;
    if (m.dungeonId) {
      const isNew = m.kind === 'dungeon_new_open';
      return `<div class="chat-line ${cls}" data-msgid="${escapeHtml(m.id || '')}" style="margin:2px 0;padding:3px 5px;border-radius:4px;background:${isNew ? 'rgba(180,45,24,0.34)' : 'rgba(122,78,18,0.28)'};border-left:2.5px solid ${isNew ? '#ffab40' : '#ffd54f'}"><button type="button" data-open-dungeon-id="${escapeHtml(m.dungeonId)}" style="all:unset;cursor:pointer;display:block;width:100%;color:${isNew ? '#FFF3C4' : '#FFE89E'};font-weight:${isNew ? '700' : '600'};line-height:1.35">${tagHtml}<span class="ct">[${tStr}]</span> ${escapeHtml(m.text)}</button></div>`;
    }
    return `<div class="chat-line ${cls}" data-msgid="${escapeHtml(m.id || '')}">${tagHtml}<span class="ct">[${tStr}]</span> ${senderEl} ${escapeHtml(m.text)}${cardHtml}</div>`;
  }

  async function renderMessages(useSnapshotOnly = false, forceScrollBottom = false) {
    syncDmUnreadDot();
    const uid = G.user ? G.user.id : '';
    const shouldStick = forceScrollBottom || isNearBottom(listEl);

    if (activeChannel === 'private') {
      const threads = privateChatService.listThreads();
      if (!miniPartnerId && threads.length > 0) {
        miniPartnerId = threads[0].partnerId;
        miniPartnerName = threads[0].partnerName;
      }
      const msgs = miniPartnerId ? await privateChatService.getHistory(G, miniPartnerId) : [];
      if (miniPartnerId) await privateChatService.markRead(G, miniPartnerId);
      syncDmUnreadDot();
      const tail = msgs.slice(-20);
      const sig = `private|${miniPartnerId}|${tail.length}|${tail[tail.length - 1]?.id || ''}`;
      if (sig === lastRenderedSig) return;
      lastRenderedSig = sig;
      if (!miniPartnerId) {
        replaceChildrenAtomic(listEl, `<div class="chat-line" style="color:#ffe082">💌 Chưa có tin nhắn riêng. Bấm ⤢ để chọn người nhắn hoặc bấm tên người chơi ở kênh Thế Giới!</div>`);
      } else {
        const hdr = `<div class="chat-line" style="color:#ffd54f;border-bottom:1px solid rgba(255,213,79,0.28);padding-bottom:3px;margin-bottom:3px">💌 Riêng với <b>${escapeHtml(miniPartnerName || miniPartnerId)}</b> <button type="button" data-open-dm-full="1" class="btn-mini" style="float:right">Đổi người</button></div>`;
        const rows = tail.map((m) => {
          const isMine = String(m.senderId).toLowerCase() === String(uid).toLowerCase();
          const tStr = new Date(m.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
          return `<div class="chat-line" data-dmid="${escapeHtml(m.id)}">${formatChannelTag('private')}<span class="ct">[${tStr}]</span> <b style="color:${isMine ? '#ffd54f' : '#80deea'}">${isMine ? 'Bạn' : escapeHtml(m.senderName)}:</b> ${escapeHtml(m.content)}</div>`;
        }).join('');
        replaceChildrenAtomic(listEl, hdr + (rows || '<div class="chat-line" style="color:#cbbba0">Hãy nhắn tin riêng...</div>'));
      }
      if (shouldStick) listEl.scrollTop = listEl.scrollHeight;
      return;
    }

    if (activeChannel === 'party') {
      const st = getPartyChatState();
      const pMsgs = Array.isArray(st.messages) ? st.messages.slice(-30) : [];
      const sig = `party|${st.partyId || 'none'}|${pMsgs.length}|${pMsgs[pMsgs.length - 1]?.msgId || ''}`;
      if (sig === lastRenderedSig) return;
      lastRenderedSig = sig;
      if (!G.partyId || (G.partyMembers || []).length < 2) {
        replaceChildrenAtomic(listEl, `<div class="chat-line" style="color:#9be7ff;font-style:italic">👥 Bạn chưa vào Tổ Đội nào. Mời người chơi khác vào đội để mở kênh [Nhóm]!</div>`);
      } else if (!pMsgs.length) {
        replaceChildrenAtomic(listEl, `<div class="chat-line" style="color:#9be7ff;font-style:italic">👥 Kênh [Nhóm] đã sẵn sàng (${G.partyMembers.length}/5 người). Gõ tin nhắn bên dưới!</div>`);
      } else {
        replaceChildrenAtomic(listEl, pMsgs.map((pm) => renderUnifiedLine({
          id: pm.msgId,
          channel: 'party',
          senderId: pm.senderId,
          sender: pm.isLeader ? `👑 ${pm.senderName}` : pm.senderName,
          text: pm.text,
          ts: pm.sentAt,
        }, uid)).join(''));
      }
      if (shouldStick) listEl.scrollTop = listEl.scrollHeight;
      return;
    }

    if (activeChannel === 'sect' || activeChannel === 'nearby') {
      const filt = localExtraMsgs.filter((m) => m.channel === activeChannel).slice(-30);
      const sig = `${activeChannel}|${filt.length}|${filt[filt.length - 1]?.id || ''}`;
      if (sig === lastRenderedSig) return;
      lastRenderedSig = sig;
      if (!filt.length) {
        const emptyMsg = activeChannel === 'sect'
          ? '⛩️ Chưa có tin nhắn Sơn Môn trong phiên này.'
          : '📍 Chưa có tin nhắn Lân Cận trong phiên này.';
        replaceChildrenAtomic(listEl, `<div class="chat-line" style="color:#cbbba0;font-style:italic">${emptyMsg}</div>`);
      } else {
        replaceChildrenAtomic(listEl, filt.map((m) => renderUnifiedLine(m, uid)).join(''));
      }
      if (shouldStick) listEl.scrollTop = listEl.scrollHeight;
      return;
    }

    if (activeChannel === 'all') {
      const worldM = (useSnapshotOnly && chatService.getSnapshot) ? chatService.getSnapshot('world') : await chatService.getMessages('world');
      const tradeM = chatService.getSnapshot ? chatService.getSnapshot('trade') : [];
      const sysM = chatService.getSnapshot ? chatService.getSnapshot('system') : [];
      const partyM = (getPartyChatState().messages || []).map((pm) => ({
        id: pm.msgId,
        channel: 'party',
        senderId: pm.senderId,
        sender: pm.senderName,
        text: pm.text,
        ts: pm.sentAt,
      }));
      const merged = [...worldM, ...tradeM, ...sysM, ...partyM, ...localExtraMsgs]
        .sort((a, b) => (a.ts || 0) - (b.ts || 0))
        .slice(-40);
      const sig = `all|${merged.length}|${merged[merged.length - 1]?.id || ''}`;
      if (sig === lastRenderedSig) return;
      lastRenderedSig = sig;
      if (!merged.length) {
        replaceChildrenAtomic(listEl, `<div class="chat-line" style="color:#cbbba0;font-style:italic">Chưa có tin nhắn mới trong phiên này.</div>`);
      } else {
        replaceChildrenAtomic(listEl, merged.map((m) => renderUnifiedLine(m, uid)).join(''));
      }
      if (shouldStick) listEl.scrollTop = listEl.scrollHeight;
      return;
    }

    const msgs = useSnapshotOnly && typeof chatService.getSnapshot === 'function'
      ? chatService.getSnapshot(activeChannel)
      : await chatService.getMessages(activeChannel);
    const tail = msgs.slice(activeChannel === 'system' ? -55 : -25);
    const sig = `${activeChannel}|${tail.length}|${tail[tail.length - 1]?.id || ''}`;
    if (sig === lastRenderedSig) return;
    lastRenderedSig = sig;
    if (!tail.length) {
      replaceChildrenAtomic(listEl, `<div class="chat-line" style="color:#cbbba0;font-style:italic">Chưa có tin nhắn mới trong phiên này.</div>`);
      return;
    }
    replaceChildrenAtomic(listEl, tail.map((m) => renderUnifiedLine(m, uid)).join(''));
    if (shouldStick) listEl.scrollTop = listEl.scrollHeight;
  }

  function renderAttachPicker() {
    if (!attachOpen || !G.P) {
      attachBox.hidden = true;
      return;
    }
    attachBox.hidden = false;
    if (!G.P.bag.length) {
      attachBox.innerHTML = '<div class="muted-note">Túi trống, không có đồ để rao.</div>';
      return;
    }
    attachBox.innerHTML = G.P.bag.slice(0, 6).map((it, i) => {
      const ref = getMarketPrice(it) * (it.stack || 1);
      return `<div class="attach-row">
        <span>${escapeHtml(it.n)}</span>
        <input type="number" id="ca_p_${i}" value="${ref}" min="1" class="price-inp"> Linh Thạch Hạ Phẩm
        <button data-postitem="${i}" class="btn-mini">Rao</button>
      </div>`;
    }).join('');
  }

  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'chatExpandBtn' || b.dataset.openDmFull) {
      audio.playUI();
      openFullChatPage(G, b.dataset.openDmFull ? 'private' : activeChannel, miniPartnerId ? { id: miniPartnerId, name: miniPartnerName } : null);
      return;
    }
    if (b.dataset.miniDmId) {
      audio.playUI();
      miniPartnerId = b.dataset.miniDmId;
      miniPartnerName = b.dataset.miniDmName || b.dataset.miniDmId;
      activeChannel = 'private';
      box.querySelectorAll('[data-ch]').forEach((x) => x.classList.toggle('active', x.dataset.ch === 'private'));
      renderMessages(true);
      return;
    }
    if (b.id === 'chatSizeBtn') {
      audio.playUI();
      heightIdx = (heightIdx + 1) % 3;
      box.classList.toggle('pc-chat-h-sm', heightIdx === 0);
      box.classList.toggle('pc-chat-h-lg', heightIdx === 2);
      writeHudV2({ chatHeightIdx: heightIdx });
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
      return;
    }
    if (b.id === 'chatAlphaBtn') {
      audio.playUI();
      alphaIdx = (alphaIdx + 1) % 3;
      box.classList.toggle('pc-chat-ghost', alphaIdx === 1);
      box.classList.toggle('pc-chat-solid', alphaIdx === 2);
      writeHudV2({ chatAlphaIdx: alphaIdx });
      return;
    }
    if (b.id === 'chatToggleBtn') {
      collapsed = !collapsed;
      box.classList.toggle('collapsed', collapsed);
      b.textContent = collapsed ? '💬 Chat' : '—';
      writeHudV2({ chatCollapsed: collapsed });
      if (!collapsed) renderMessages(true, true);
      return;
    }
    if (b.dataset.openDungeonId) {
      audio.playUI();
      openDungeon100Lobby(G, 'open', b.dataset.openDungeonId);
      return;
    }
    if (b.dataset.ch) {
      activeChannel = b.dataset.ch;
      if (activeChannel !== 'all') sendChannel = activeChannel;
      if (activeChannel === 'system') chatService.markSystemNoticesRead?.();
      syncChannelUi();
      // Render local RAM snapshot immediately (0ms lag!), then refresh from cloud in background
      lastRenderedSig = '';
      renderMessages(true, true);
      if (!['private', 'party', 'sect', 'nearby'].includes(activeChannel)) renderMessages(false, true);
      return;
    }
    if (b.id === 'chatAttachBtn') {
      attachOpen = !attachOpen;
      renderAttachPicker();
      return;
    }
    if (b.id === 'chatSendBtn') {
      await sendChatText();
      return;
    }
    if (b.dataset.postitem != null && G.P) {
      const idx = +b.dataset.postitem;
      const it = G.P.bag[idx];
      if (!it) return;
      const price = Math.max(1, parseInt(document.getElementById(`ca_p_${idx}`)?.value, 10) || getMarketPrice(it));
      const uid = G.user ? G.user.id : '';
      if (it.kind === 'furnace' && it.furnaceId) {
        const holder = findAnyFurnaceHolder(G.P, it.furnaceId);
        if (holder) {
          G.say(`🔒 Đan Lô [${it.n}] đang được ${holder.name} trang bị! Hãy tháo/đổi lò khác trước khi rao bán.`, 3.8);
          return;
        }
      }
      const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
      const res = await marketService.createListing({ sellerId: uid, sellerName: myName, item: it, price });
      if (!res.ok) return;
      G.P.bag.splice(idx, 1);
      if (it.kind === 'furnace' && it.furnaceId) detachFurnaceOwnership(G.P, it.furnaceId);
      activeChannel = 'trade';
      box.querySelectorAll('[data-ch]').forEach((x) => x.classList.toggle('active', x.dataset.ch === 'trade'));
      await chatService.postMessage({
        channel: 'trade',
        senderId: uid,
        sender: myName,
        text: `Rao bán [${it.n}] giá ${price} Linh Thạch Hạ Phẩm!`,
        itemCard: { listingId: res.listing.id, itemName: it.n, tier: it.t || 0, enh: it.enh || 0, price, slot: it.s },
      });
      attachOpen = false;
      attachBox.hidden = true;
      G.autoSave();
      G.refreshChat();
      return;
    }
    if (b.dataset.chatbuy && G.P) {
      if (G.P.bag.length >= MAX_BAG) {
        G.say(`⚠ Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})!`, 3.5);
        return;
      }
      const uid = G.user ? G.user.id : '';
      const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
      const res = await marketService.buyListing({ listingId: b.dataset.chatbuy, buyerId: uid, buyerName: myName, buyerGold: G.P.gold });
      if (!res.ok) { G.say(`⚠ ${res.error}`, 3.5); return; }
      if (res.serverGold != null) G.P.gold = Number(res.serverGold);
      else G.P.gold -= res.price;
      if (!addItemToBag(G.P, res.item)) G.P.bag.push(res.item);
      syncFurnaceOwnershipOnReceive(G.P, res.item);
      audio.playPickup();
      G.say(`✅ Đã mua [${res.item.n}] từ kênh Chat giá ${res.price} Linh Thạch Hạ Phẩm!`, 4.5);
      G.autoSave();
      G.refreshChat();
    }
  });

  if (selEl) {
    selEl.addEventListener('change', () => {
      sendChannel = selEl.value || 'world';
      activeChannel = sendChannel;
      if (activeChannel === 'system') chatService.markSystemNoticesRead?.();
      syncChannelUi();
      lastRenderedSig = '';
      renderMessages(true, true);
    });
  }

  function returnFocusToGameCanvas() {
    if (inpEl) inpEl.blur();
    const cv = document.getElementById('c');
    if (cv && typeof cv.focus === 'function') {
      try { cv.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  }

  async function sendChatText(returnFocusAfter = false) {
    if (!G.P || !inpEl) return;
    const text = inpEl.value.trim();
    if (!text) {
      if (returnFocusAfter) returnFocusToGameCanvas();
      return;
    }
    const targetCh = activeChannel === 'all' ? sendChannel : activeChannel;
    if (targetCh === 'party') {
      const r = sendPartyChatMessage(G, text);
      if (!r.ok) {
        G.say?.(`⚠ ${r.error || 'Chưa ở trong Tổ Đội.'}`, 3);
      } else {
        inpEl.value = '';
        lastRenderedSig = '';
        renderMessages(true, true);
      }
      if (returnFocusAfter) returnFocusToGameCanvas();
      return;
    }
    if (targetCh === 'sect' || targetCh === 'nearby') {
      const uid = G.user ? G.user.id : '';
      const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
      localExtraMsgs.push({
        id: `loc_${targetCh}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        channel: targetCh,
        senderId: uid,
        sender: myName,
        text,
        ts: Date.now(),
      });
      if (localExtraMsgs.length > 80) localExtraMsgs.shift();
      inpEl.value = '';
      lastRenderedSig = '';
      renderMessages(true, true);
      if (returnFocusAfter) returnFocusToGameCanvas();
      return;
    }
    if (targetCh === 'private') {
      if (!miniPartnerId) {
        openFullChatPage(G, 'private');
        return;
      }
      const r = await privateChatService.sendMessage(G, {
        receiverUserId: miniPartnerId,
        receiverName: miniPartnerName || miniPartnerId,
        content: text,
      });
      if (!r.ok) { G.say?.(`⚠ ${r.error}`, 3); return; }
      inpEl.value = '';
      G.refreshChat(true);
      if (returnFocusAfter) returnFocusToGameCanvas();
      return;
    }
    const uid = G.user ? G.user.id : '';
    const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
    const ch = targetCh === 'system' ? 'world' : targetCh;
    const postRes = await chatService.postMessage({ channel: ch, senderId: uid, sender: myName, text });
    if (postRes && postRes.ok === false) {
      G.say?.(`⚠ ${postRes.error || 'Tin nhắn không hợp lệ.'}`, 3);
      return;
    }
    inpEl.value = '';
    G.refreshChat(true);
    if (returnFocusAfter) returnFocusToGameCanvas();
  }

  if (inpEl) {
    inpEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        sendChatText(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        returnFocusToGameCanvas();
      }
    });
  }

  // Global PC Enter hotkey: press Enter in-game to focus chat, send on 2nd Enter & blur straight back to Canvas!
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.metaKey) return;
      if (G.controlMode !== 'pc' || !G.P || G.D || G.pause) return;
      if (document.body.classList.contains('ui-page-open')) return;
      const ov = document.getElementById('ov');
      if (ov && !ov.hidden) return;
      const ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable)) return;
      if (!inpEl) return;
      e.preventDefault();
      if (collapsed) {
        collapsed = false;
        box.classList.remove('collapsed');
        const tbtn = box.querySelector('#chatToggleBtn');
        if (tbtn) tbtn.textContent = '—';
        renderMessages(true, true);
      }
      inpEl.focus();
    });
  }

  G.openFullChat = (ch, partner = null) => openFullChatPage(G, ch || activeChannel, partner);
  G.openPrivateChatWith = (partnerId, partnerName) => openFullChatPage(G, 'private', { id: partnerId, name: partnerName });
  G.refreshChat = (fromRealtimePush = false) => {
    renderMessages(Boolean(fromRealtimePush));
    if (typeof activeFullChatRefresh === 'function') {
      activeFullChatRefresh(Boolean(fromRealtimePush));
    }
  };

  if (typeof chatService.subscribe === 'function') {
    chatService.subscribe(() => {
      lastRenderedSig = '';
      renderMessages(true);
      if (typeof activeFullChatRefresh === 'function') activeFullChatRefresh(true);
    });
  }
  if (typeof privateChatService.subscribe === 'function') {
    privateChatService.subscribe(() => {
      syncDmUnreadDot();
      if (activeChannel === 'private') {
        lastRenderedSig = '';
        renderMessages(true);
      }
      if (typeof activeFullChatRefresh === 'function') activeFullChatRefresh(true);
    });
  }

  if (typeof setInterval !== 'undefined') {
    setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (activeChannel !== 'private') renderMessages(false).catch(() => {});
      if (typeof activeFullChatRefresh === 'function') activeFullChatRefresh(false);
    }, 3500);
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { renderMessages(false).catch(() => {}); });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) renderMessages(false).catch(() => {});
    });
  }

  renderMessages(false);
}
