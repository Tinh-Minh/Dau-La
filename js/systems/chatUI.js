import { findAnyFurnaceHolder, detachFurnaceOwnership } from './companionAlchemy.js';
// Collapsible World Chat HUD + Full-Page Chat (Thế Giới / Mua Bán / Hệ Thống) with clickable Item Trade Cards
import { chatService } from '../services/chatService.js';
import { marketService } from '../services/marketService.js';
import { MAX_BAG, ITEM_COLORS, getMarketPrice, addItemToBag, syncFurnaceOwnershipOnReceive } from '../config/items.js';
import { audio } from '../core/audio.js';
import { openPage, showToast, getPageNavToken, bumpPageNavToken } from '../core/uiManager.js';

let activeFullChatRefresh = null;

function escapeHtml(s) {
  return (s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function openFullChatPage(G, initialChannel = 'world') {
  if (!G || !G.P || G.D) return;
  let activeChannel = ['world', 'trade', 'system'].includes(initialChannel) ? initialChannel : 'world';
  let searchQ = '';

  let lastFullFeedSig = '';

  const buildFeedHtml = (msgs, uid) => {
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
        html: `<div class="ui-inspector-empty">Chưa có tin nhắn nào${q ? ` khớp "${escapeHtml(searchQ)}"` : ''}.</div>`,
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
            <div class="ui-city-sub">Giá rao: <b style="color:#9A6300">${(c.price || 0).toLocaleString('vi-VN')} LT</b></div>
          </div>
          ${isMine
            ? '<span style="font-size:11.5px;color:#524331">Của bạn</span>'
            : `<button type="button" data-fchatbuy="${c.listingId}" class="ui-btn ui-btn-xs ui-btn-gold">Mua ngay</button>`}
        </div>`;
      }
      const cls = m.channel === 'system' ? 'sys' : m.channel === 'trade' ? 'trd' : '';
      return `<div class="ui-chat-msg ${cls}" data-msgid="${escapeHtml(m.id || '')}">
        <div style="display:flex;justify-content:space-between;gap:8px;font-size:11px;color:#524331;margin-bottom:2px">
          <b style="color:${m.channel === 'system' ? '#7C1D12' : m.channel === 'trade' ? '#104B8C' : '#3B1E06'}">${escapeHtml(m.sender)}</b>
          <span>[${tStr}]</span>
        </div>
        <div style="font-size:13px;line-height:1.45">${escapeHtml(m.text)}</div>
        ${cardHtml}
      </div>`;
    }).join('');
    return { sig, html };
  };

  const render = async () => {
    const navTok = bumpPageNavToken();
    const msgs = await chatService.getMessages(activeChannel);
    if (getPageNavToken() !== navTok) return;
    const uid = G.user && G.user.id ? G.user.id : '';
    const built = buildFeedHtml(msgs, uid);
    lastFullFeedSig = built.sig;
    const feedHtml = built.html;

    const attachHtml = !G.P.bag.length
      ? `<div class="ui-inspector-empty">Túi đồ đang trống — không có vật phẩm để rao bán.</div>`
      : G.P.bag.map((it, i) => {
          const ref = getMarketPrice(it) * (it.stack || 1);
          const col = ITEM_COLORS[it.t || 0] || '#3B3328';
          return `<div class="ui-city-item" style="border-left:3px solid ${col}">
            <div class="ui-city-info">
              <div class="ui-city-name" style="color:${col}">${escapeHtml(it.n)}${it.enh ? ` +${it.enh}` : ''}${(it.stack || 1) > 1 ? ` ×${it.stack}` : ''}</div>
              <div class="ui-city-sub">TT gợi ý: ${ref} LT</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
              <input type="number" min="1" value="${ref}" id="fc_p_${i}" class="ui-input" style="width:72px;padding:4px 6px;font-size:12px;text-align:right">
              <button type="button" data-fpostitem="${i}" class="ui-btn ui-btn-xs ui-btn-jade">Rao</button>
            </div>
          </div>`;
        }).join('');

    const bodyHtml = `
      <div class="ui-grid-2-wide">
        <section class="ui-panel" style="min-height:0">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <input id="fcSearch" class="ui-input" placeholder="Tìm tin nhắn, người gửi hoặc tên vật phẩm..." value="${escapeHtml(searchQ)}" style="flex:1;min-width:160px">
            <button type="button" data-act="fc_search" class="ui-btn ui-btn-xs ui-btn-gold">Tìm</button>
            ${searchQ ? '<button type="button" data-act="fc_clear" class="ui-btn ui-btn-xs ui-btn-sec">Xóa lọc</button>' : ''}
          </div>
          <div id="fcFeed" class="ui-chat-feed" style="flex:1;min-height:0">${feedHtml}</div>
          <div class="ui-chat-composer">
            <input id="fcInput" class="ui-input" maxlength="140" placeholder="${activeChannel === 'system' ? 'Kênh Hệ Thống chỉ đọc — gửi tin sẽ đăng sang Thế Giới...' : 'Nhập tin nhắn gửi kênh hiện tại...'}" style="flex:1">
            <button type="button" data-act="fc_send" class="ui-btn ui-btn-gold">Gửi</button>
          </div>
        </section>

        <section class="ui-panel" style="min-height:0">
          <div class="ui-panel-title">🎒 Đính Kèm & Rao Bán Từ Túi (${G.P.bag.length})</div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:4px">
            Rao vật phẩm trực tiếp thành thẻ <b>Mua ngay</b> trên kênh Mua Bán & đồng bộ lên Chợ Liên Tài Khoản.
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${attachHtml}
          </div>
        </section>
      </div>
    `;

    openPage(G, {
      id: 'full_chat',
      icon: '💬',
      title: 'Kênh Chat Đại Lục',
      subtitle: activeChannel === 'world' ? 'Kênh Thế Giới — Giao lưu tu sĩ toàn đại lục' : activeChannel === 'trade' ? 'Kênh Mua Bán — Thẻ vật phẩm mua trực tiếp' : 'Kênh Hệ Thống — Thông báo Độ Kiếp & Thiên Cơ',
      theme: 'ink',
      tabs: [
        { id: 'world', icon: '🌍', label: 'Thế Giới' },
        { id: 'trade', icon: '💰', label: 'Mua Bán' },
        { id: 'system', icon: '📢', label: 'Hệ Thống' },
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
      footerLeftHtml: `<span class="ui-hk-hint">Nhấn <b>Enter</b> để gửi nhanh · Tự động đồng bộ với khung Chat mini</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const feedEl = pageEl.querySelector('#fcFeed');
        if (feedEl) feedEl.scrollTop = feedEl.scrollHeight;
        // Patch ONLY #fcFeed in-place on realtime/polling updates so user typing in #fcInput is never disrupted!
        activeFullChatRefresh = async (useSnapshotOnly = false) => {
          const liveFeed = pageEl.querySelector('#fcFeed');
          if (!liveFeed) return;
          const msgs = useSnapshotOnly && typeof chatService.getSnapshot === 'function'
            ? chatService.getSnapshot(activeChannel)
            : await chatService.getMessages(activeChannel);
          const uid = G.user ? G.user.id : 'guest_offline';
          const built = buildFeedHtml(msgs, uid);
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
          const myUid = G.user ? G.user.id : 'guest_offline';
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

        const inpEl = pageEl.querySelector('#fcInput');
        if (inpEl) {
          inpEl.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') { e.preventDefault(); sendFull(); }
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
            const myUid = G.user ? G.user.id : 'guest_offline';
            const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
            const res = await marketService.createListing({ sellerId: myUid, sellerName: myName, item: it, price });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3200); return; }
            G.P.bag.splice(idx, 1);
            if (it.kind === 'furnace' && it.furnaceId) {
              detachFurnaceOwnership(G.P, it.furnaceId);
            }
            activeChannel = 'trade';
            await chatService.postMessage({
              channel: 'trade',
              senderId: myUid,
              sender: myName,
              text: `Rao bán [${it.n}] giá ${price} LT!`,
              itemCard: { listingId: res.listing.id, itemName: it.n, tier: it.t || 0, enh: it.enh || 0, price, slot: it.s },
            });
            showToast(`📤 Đã rao bán [${it.n}] (${price} LT) lên kênh Mua Bán!`, 'success', 3500);
            G.autoSave();
            if (G.refreshChat) G.refreshChat();
            else render();
            return;
          }
          if (b.dataset.fchatbuy) {
            if (G.P.bag.length >= MAX_BAG) {
              showToast(`⚠ Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})! Hãy dọn bớt chỗ trước khi mua.`, 'error', 3500);
              return;
            }
            const myUid = G.user ? G.user.id : 'guest_offline';
            const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
            const res = await marketService.buyListing({ listingId: b.dataset.fchatbuy, buyerId: myUid, buyerName: myName, buyerGold: G.P.gold });
            if (!res.ok) { showToast(`⚠ ${res.error}`, 'error', 3500); return; }
            if (res.serverGold != null) G.P.gold = Number(res.serverGold);
            else G.P.gold -= res.price;
            if (!addItemToBag(G.P, res.item)) G.P.bag.push(res.item);
            syncFurnaceOwnershipOnReceive(G.P, res.item);
            audio.playPickup();
            showToast(`✅ Đã mua [${res.item.n}] giá ${res.price} LT!`, 'success', 3800);
            G.say(`✅ Đã mua [${res.item.n}] từ kênh Chat giá ${res.price} LT!`, 4.5);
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

export function initWorldChatUI(G) {
  if (typeof document === 'undefined') return;
  const box = document.getElementById('worldChat');
  if (!box) return;

  let activeChannel = 'world'; // 'world' | 'trade' | 'system'
  let collapsed = false;
  let attachOpen = false;

  const listEl = box.querySelector('#chatMessages');
  const inpEl = box.querySelector('#chatInput');
  const attachBox = box.querySelector('#chatAttachBox');

  let lastRenderedSig = '';

  async function renderMessages(useSnapshotOnly = false) {
    const msgs = useSnapshotOnly && typeof chatService.getSnapshot === 'function'
      ? chatService.getSnapshot(activeChannel)
      : await chatService.getMessages(activeChannel);
    const tail = msgs.slice(-25);
    const sig = `${activeChannel}|${tail.length}|${tail[tail.length - 1]?.id || ''}`;
    if (sig === lastRenderedSig) return;
    lastRenderedSig = sig;
    const uid = G.user ? G.user.id : 'guest_offline';
    listEl.innerHTML = tail.map((m) => {
      const tStr = new Date(m.ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      let cardHtml = '';
      if (m.itemCard) {
        const c = m.itemCard;
        const col = ITEM_COLORS[c.tier || 0] || '#ffd740';
        const isMine = m.senderId === uid;
        cardHtml = `<div class="chat-item-card" style="border-color:${col}">
          <span style="color:${col};font-weight:700">[${escapeHtml(c.itemName)}${c.enh ? ` +${c.enh}` : ''}]</span>
          <span class="cic-price">${c.price} LT</span>
          ${isMine ? '<span class="cic-own">Của bạn</span>' : `<button data-chatbuy="${c.listingId}" class="btn-mini">Mua ngay</button>`}
        </div>`;
      }
      const cls = m.channel === 'system' ? 'chat-sys' : m.channel === 'trade' ? 'chat-trd' : '';
      return `<div class="chat-line ${cls}" data-msgid="${escapeHtml(m.id || '')}"><span class="ct">[${tStr}]</span> <b>${escapeHtml(m.sender)}:</b> ${escapeHtml(m.text)}${cardHtml}</div>`;
    }).join('');
    listEl.scrollTop = listEl.scrollHeight;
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
        <input type="number" id="ca_p_${i}" value="${ref}" min="1" class="price-inp"> LT
        <button data-postitem="${i}" class="btn-mini">Rao</button>
      </div>`;
    }).join('');
  }

  box.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.id === 'chatExpandBtn') {
      audio.playUI();
      openFullChatPage(G, activeChannel);
      return;
    }
    if (b.id === 'chatToggleBtn') {
      collapsed = !collapsed;
      box.classList.toggle('collapsed', collapsed);
      b.textContent = collapsed ? '💬 Chat' : '—';
      if (!collapsed) renderMessages();
      return;
    }
    if (b.dataset.ch) {
      activeChannel = b.dataset.ch;
      box.querySelectorAll('[data-ch]').forEach((x) => x.classList.toggle('active', x.dataset.ch === activeChannel));
      renderMessages();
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
      const uid = G.user ? G.user.id : 'guest_offline';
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
      if (it.kind === 'furnace' && it.furnaceId) {
        detachFurnaceOwnership(G.P, it.furnaceId);
      }
      activeChannel = 'trade';
      box.querySelectorAll('[data-ch]').forEach((x) => x.classList.toggle('active', x.dataset.ch === 'trade'));
      await chatService.postMessage({
        channel: 'trade',
        senderId: uid,
        sender: myName,
        text: `Rao bán [${it.n}] giá ${price} LT!`,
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
        G.say(`⚠ Túi đồ đã đầy (${G.P.bag.length}/${MAX_BAG})! Hãy dọn bớt chỗ trước khi mua.`, 3.5);
        return;
      }
      const uid = G.user ? G.user.id : 'guest_offline';
      const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
      const res = await marketService.buyListing({ listingId: b.dataset.chatbuy, buyerId: uid, buyerName: myName, buyerGold: G.P.gold });
      if (!res.ok) {
        G.say(`⚠ ${res.error}`, 3.5);
        return;
      }
      if (res.serverGold != null) G.P.gold = Number(res.serverGold);
      else G.P.gold -= res.price;
      if (!addItemToBag(G.P, res.item)) G.P.bag.push(res.item);
      syncFurnaceOwnershipOnReceive(G.P, res.item);
      audio.playPickup();
      G.say(`✅ Đã mua [${res.item.n}] từ kênh Chat giá ${res.price} LT!`, 4.5);
      G.autoSave();
      G.refreshChat();
    }
  });

  async function sendChatText() {
    if (!G.P || !inpEl) return;
    const text = inpEl.value.trim();
    if (!text) return;
    const uid = G.user ? G.user.id : 'guest_offline';
    const myName = G.P.name || (G.user ? G.user.displayName : 'Tu Sĩ');
    const ch = activeChannel === 'system' ? 'world' : activeChannel;
    const postRes = await chatService.postMessage({ channel: ch, senderId: uid, sender: myName, text });
    if (postRes && postRes.ok === false) {
      G.say?.(`⚠ ${postRes.error || 'Tin nhắn không hợp lệ.'}`, 3);
      return;
    }
    inpEl.value = '';
    G.refreshChat();
  }

  if (inpEl) {
    inpEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); sendChatText(); }
    });
  }

  G.openFullChat = (ch) => openFullChatPage(G, ch || activeChannel);
  G.refreshChat = (fromRealtimePush = false) => {
    renderMessages(Boolean(fromRealtimePush));
    if (typeof activeFullChatRefresh === 'function') {
      activeFullChatRefresh(Boolean(fromRealtimePush));
    }
  };

  // Subscribe to instant Realtime push events (postgres_changes + WebSocket broadcast)
  if (typeof chatService.subscribe === 'function') {
    chatService.subscribe(() => {
      renderMessages(true);
      if (typeof activeFullChatRefresh === 'function') {
        activeFullChatRefresh(true);
      }
    });
  }

  // Smart polling fallback every 3.5s (only updates DOM when a brand-new message ID arrives — zero flicker!)
  if (typeof setInterval !== 'undefined') {
    setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      renderMessages(false).catch(() => {});
      if (typeof activeFullChatRefresh === 'function') {
        activeFullChatRefresh(false);
      }
    }, 3500);
  }

  // Immediate refresh when returning to tab or network reconnects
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
