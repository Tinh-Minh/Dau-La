// Commission Board System (Bảng Đơn Đặt Hàng: Luyện Đan / Rèn Binh / Nông Sản / Yêu Đan) — Batch 3

import { countMaterialInBag, consumeMaterialFromBag } from '../config/items.js';
import { getWorldClockInfo } from './worldClock.js';
import { adjustNpcSentiment } from './npcMemory.js';
import { ensureEconomyState } from './economyEngine.js';
import { audio } from '../core/audio.js';
import { openPage, getCommerceNavTabs, handleCommerceNavTab, showToast } from '../core/uiManager.js';

const QUALITY_RANK = { waste: 0, low: 1, mid: 2, high: 3, supreme: 4, top: 4, divine: 5 };
const QUALITY_LABEL = { mid: 'Trung Phẩm+', high: 'Thượng Phẩm+', supreme: 'Cực Phẩm+', divine: 'Thần Đan' };

const COMMISSION_TEMPLATES = [
  {
    type: 'alchemy',
    icon: '⚗️',
    title: 'Đơn Luyện Đan: Hồi Huyết Khẩn Cấp',
    npc: 'Đan Sư Thanh Hư',
    desc: 'Giao 2 viên Đan Hồi Phục bất kỳ (không nhận Phế Đan).',
    req: { kind: 'pill_any', qty: 2, minQuality: 'low' },
    rewardGold: 140,
    deposit: 35,
    repKey: 'alchemy',
    repGain: 15,
    daysLimit: 2,
  },
  {
    type: 'alchemy',
    icon: '✨',
    title: 'Đơn Đặt Đan Thượng Phẩm',
    npc: 'Mộc Lão',
    desc: 'Giao 1 viên đan từ Trung Phẩm trở lên cho đệ tử chuẩn bị đột phá.',
    req: { kind: 'pill_any', qty: 1, minQuality: 'mid' },
    rewardGold: 240,
    deposit: 60,
    repKey: 'alchemy',
    repGain: 25,
    daysLimit: 2,
  },
  {
    type: 'forging',
    icon: '⚒️',
    title: 'Đơn Gia Công Binh Khí (+3)',
    npc: 'Thợ Rèn Huyền Thiết',
    desc: 'Giao 1 Vũ Khí đã cường hóa từ +3 trở lên.',
    req: { kind: 'equip_enh', slot: 'weapon', minEnh: 3 },
    rewardGold: 380,
    deposit: 90,
    repKey: 'forging',
    repGain: 30,
    daysLimit: 3,
  },
  {
    type: 'forging',
    icon: '🛡️',
    title: 'Đơn Giáp Phòng Hộ Biên Cảnh',
    npc: 'Hắc Đao Phủ',
    desc: 'Giao 1 món Giáp/Hộ Thân đã cường hóa từ +1 trở lên.',
    req: { kind: 'equip_enh', slot: 'armor', minEnh: 1 },
    rewardGold: 210,
    deposit: 50,
    repKey: 'forging',
    repGain: 20,
    daysLimit: 2,
  },
  {
    type: 'farming',
    icon: '🌿',
    title: 'Đơn Thu Mua Linh Thảo Sạch',
    npc: 'Bác Nông Dân',
    desc: 'Giao 4 Linh Thảo Bách Niên tươi.',
    req: { kind: 'material', matKind: 'herb_100', qty: 4 },
    rewardGold: 130,
    deposit: 30,
    repKey: 'merchant',
    repGain: 14,
    daysLimit: 2,
  },
  {
    type: 'cooking',
    icon: '🔥',
    title: 'Đơn Tẩm Bổ Quán Thanh Vân',
    npc: 'Chủ Quán Thanh Vân',
    desc: 'Giao 3 Yêu Đan để hầm nồi linh canh chiêu đãi khách quý.',
    req: { kind: 'material', matKind: 'beast_core', qty: 3 },
    rewardGold: 185,
    deposit: 45,
    repKey: 'merchant',
    repGain: 18,
    daysLimit: 2,
  },
  {
    type: 'forging',
    icon: '💎',
    title: 'Đơn Cung Ứng Đá Cường Hóa',
    npc: 'Chưởng Quầy Tụ Bảo Các',
    desc: 'Giao 3 Đá Cường Hóa cho xưởng rèn thành Thiên Thành.',
    req: { kind: 'material', matKind: 'enhance_stone', qty: 3 },
    rewardGold: 220,
    deposit: 55,
    repKey: 'merchant',
    repGain: 20,
    daysLimit: 2,
  },
];

export function ensureCommissions(P, clock = null) {
  if (!P) return null;
  const ci = getWorldClockInfo(clock);
  if (!P.commissions || typeof P.commissions !== 'object') {
    P.commissions = { boardDay: 0, list: [], completed: 0, failed: 0 };
  }
  if (!Array.isArray(P.commissions.list)) P.commissions.list = [];

  // Auto-fail expired accepted commissions
  for (const c of P.commissions.list) {
    if (c.status === 'accepted' && ci.day > c.dueDay) {
      c.status = 'expired';
      P.commissions.failed = (P.commissions.failed || 0) + 1;
      ensureEconomyState(P);
      P.reputation[c.repKey] = Math.max(-500, (P.reputation[c.repKey] || 0) - 10);
      adjustNpcSentiment(P, c.npc, -25, 'commission_failed', `Trễ hạn đơn [${c.title}]`, clock);
    }
  }

  // Refresh open board once per in-game day
  if (P.commissions.boardDay !== ci.day || P.commissions.list.length === 0) {
    const keep = P.commissions.list.filter((c) => c.status === 'accepted');
    const refreshed = [];
    for (let i = 0; i < 5; i++) {
      const tpl = COMMISSION_TEMPLATES[(ci.day * 3 + i) % COMMISSION_TEMPLATES.length];
      refreshed.push({
        id: `com_d${ci.day}_${i}`,
        ...tpl,
        req: { ...tpl.req },
        status: 'open', // open | accepted | done | expired
        acceptedDay: 0,
        dueDay: ci.day + tpl.daysLimit,
      });
    }
    P.commissions.list = [...keep, ...refreshed];
    P.commissions.boardDay = ci.day;
  }
  return P.commissions;
}

function isValidCommissionPill(it, minRank) {
  if (!it) return false;
  const isPill = Boolean(
    it.isCraftedPill
    || it.kind === 'crafted_pill'
    || it.kind === 'hp_pill'
    || it.kind === 'mp_pill'
    || it.kind === 'tuvi_pill'
  );
  if (!isPill) return false;
  if (it.isWaste || it.quality === 'waste' || it.pillQuality === 'waste') return false;
  const qKey = it.quality || it.pillQuality || (it.isMarketPill ? 'low' : 'mid');
  const q = QUALITY_RANK[qKey] ?? 1;
  return q >= minRank;
}

export function canFulfillCommission(P, com) {
  if (!P || !com || !com.req) return { ok: false, progress: 'Không hợp lệ' };
  const r = com.req;
  if (r.kind === 'material') {
    const have = countMaterialInBag(P, r.matKind);
    return { ok: have >= r.qty, progress: `${have}/${r.qty}` };
  }
  if (r.kind === 'pill_any') {
    const minR = QUALITY_RANK[r.minQuality || 'low'] ?? 1;
    let count = 0;
    for (const it of (P.bag || [])) {
      if (isValidCommissionPill(it, minR)) count += (it.stack || 1);
    }
    const qLbl = QUALITY_LABEL[r.minQuality] || 'Đan thường+';
    return { ok: count >= r.qty, progress: `${Math.min(count, r.qty)}/${r.qty} (${qLbl})` };
  }
  if (r.kind === 'equip_enh') {
    const found = (P.bag || []).some((it) => it && (it.s === r.slot || (r.slot === 'armor' && ['armor', 'helm', 'pants', 'boots'].includes(it.s))) && (it.enh || 0) >= r.minEnh);
    return { ok: found, progress: found ? `Đủ 1 món +${r.minEnh}+` : `Cần +${r.minEnh}+ trong túi` };
  }
  return { ok: false, progress: '0/1' };
}

export function acceptCommission(G, comId) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const st = ensureCommissions(G.P, G.worldClock);
  const com = st.list.find((c) => c.id === comId);
  if (!com || com.status !== 'open') return { ok: false, msg: 'Đơn này không còn mở.' };
  const ci = getWorldClockInfo(G.worldClock);
  com.status = 'accepted';
  com.acceptedDay = ci.day;
  com.dueDay = ci.day + com.daysLimit;
  G.P.gold = (G.P.gold || 0) + com.deposit;
  G.say(`📋 Đã nhận đơn [${com.title}] của ${com.npc}! Nhận trước tiền cọc +${com.deposit} Linh Thạch Hạ Phẩm (hạn ngày ${com.dueDay}).`, 4.5);
  audio.playPickup();
  G.autoSave();
  return { ok: true, com };
}

export function turnInCommission(G, comId) {
  if (!G || !G.P) return { ok: false, msg: 'Chưa có nhân vật.' };
  const P = G.P;
  const st = ensureCommissions(P, G.worldClock);
  const com = st.list.find((c) => c.id === comId);
  if (!com || (com.status !== 'accepted' && com.status !== 'open')) {
    return { ok: false, msg: 'Đơn hàng không hợp lệ hoặc đã hoàn thành.' };
  }
  const chk = canFulfillCommission(P, com);
  if (!chk.ok) return { ok: false, msg: `Chưa đủ vật phẩm giao (${chk.progress}).` };

  const r = com.req;
  if (r.kind === 'material') {
    consumeMaterialFromBag(P, r.matKind, r.qty);
  } else if (r.kind === 'pill_any') {
    let need = r.qty;
    const minR = QUALITY_RANK[r.minQuality || 'low'] ?? 1;
    for (let i = P.bag.length - 1; i >= 0 && need > 0; i--) {
      const it = P.bag[i];
      if (!isValidCommissionPill(it, minR)) continue;
      const stk = it.stack || 1;
      if (stk <= need) {
        need -= stk;
        P.bag.splice(i, 1);
      } else {
        it.stack = stk - need;
        need = 0;
      }
    }
  } else if (r.kind === 'equip_enh') {
    const idx = P.bag.findIndex((it) => it && (it.s === r.slot || (r.slot === 'armor' && ['armor', 'helm', 'pants', 'boots'].includes(it.s))) && (it.enh || 0) >= r.minEnh);
    if (idx >= 0) P.bag.splice(idx, 1);
  }

  const remainingPay = com.status === 'accepted' ? (com.rewardGold - com.deposit) : com.rewardGold;
  P.gold = (P.gold || 0) + remainingPay;
  com.status = 'done';
  st.completed = (st.completed || 0) + 1;
  ensureEconomyState(P);
  P.reputation[com.repKey] = Math.min(1000, (P.reputation[com.repKey] || 0) + com.repGain);
  P.reputation.merchant = Math.min(1000, (P.reputation.merchant || 0) + 8);
  adjustNpcSentiment(P, com.npc, 35, 'commission_done', `Hoàn thành đúng hạn [${com.title}]`, G.worldClock);

  G.say(`✅ Giao đơn [${com.title}] thành công! +${remainingPay} Linh Thạch Hạ Phẩm · Uy tín ${com.repKey === 'alchemy' ? 'Đan Sư' : com.repKey === 'forging' ? 'Thợ Rèn' : 'Thương Nhân'} +${com.repGain}!`, 5);
  audio.playPickup();
  G.autoSave();
  return { ok: true, pay: remainingPay };
}

export function openCommissionBoardUI(G) {
  if (!G || !G.P || G.D) return;
  if (typeof G.openTradeHub === 'function') return G.openTradeHub('commissions');
  import('./tradeHubShell.js').then((m) => m.openTradeHub(G, 'commissions')).catch(() => {});
}

export function _legacyOpenCommissionBoardUI(G) {
  if (!G.P || G.D) return;
  const render = () => {
    const st = ensureCommissions(G.P, G.worldClock);
    const ci = getWorldClockInfo(G.worldClock);
    const eco = ensureEconomyState(G.P);
    const rep = G.P.reputation || {};

    const accepted = st.list.filter((c) => c.status === 'accepted');
    const openList = st.list.filter((c) => c.status === 'open');
    const doneCount = st.completed || 0;

    const cardHtml = (c) => {
      const chk = canFulfillCommission(G.P, c);
      const isAcc = c.status === 'accepted';
      return `<div class="ui-city-item" style="border-left:3px solid ${isAcc ? '#1e88e5' : '#d4af37'};flex-direction:column;align-items:stretch;gap:6px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <div class="ui-city-name">${c.icon} ${c.title}</div>
          <b style="color:#9A6300;font-size:12.5px">Thưởng: ${c.rewardGold} Linh Thạch Hạ Phẩm</b>
        </div>
        <div class="ui-city-sub">${c.desc}</div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#524331;flex-wrap:wrap;gap:6px">
          <span>Người đặt: <b>${c.npc}</b> · Cọc: ${c.deposit} Linh Thạch Hạ Phẩm · Hạn: Ngày ${c.dueDay}</span>
          <span style="color:${chk.ok ? '#1b873f' : '#b71c1c'};font-weight:700">Tiến độ: ${chk.progress}</span>
        </div>
        <div style="display:flex;gap:6px;justify-content:flex-end">
          ${!isAcc ? `<button type="button" data-acc="${c.id}" class="ui-btn ui-btn-xs ui-btn-sec">Nhận đơn (+${c.deposit} Linh Thạch Hạ Phẩm cọc)</button>` : ''}
          <button type="button" data-turn="${c.id}" class="ui-btn ui-btn-xs ${chk.ok ? 'ui-btn-jade' : 'ui-btn-sec'}" ${chk.ok ? '' : 'disabled'}>✓ Giao hàng</button>
        </div>
      </div>`;
    };

    const bodyHtml = `
      <div class="ui-grid-2-eq">
        <section class="ui-panel">
          <div class="ui-panel-title">📋 Đơn Đang Mở — Ngày ${ci.day} (${openList.length})</div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:6px">
            Uy tín: <b>Đan Sư ${rep.alchemy || 0}</b> · <b>Thợ Rèn ${rep.forging || 0}</b> · <b>Thương Nhân ${rep.merchant || 0}</b> · Đã hoàn thành: <b>${doneCount}</b>
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${openList.length ? openList.map(cardHtml).join('') : '<div class="ui-inspector-empty">Đã nhận hết đơn hôm nay. Sang ngày mới sẽ có đơn mới!</div>'}
          </div>
        </section>
        <section class="ui-panel">
          <div class="ui-panel-title">⏳ Đơn Đang Thực Hiện (${accepted.length})</div>
          <div style="font-size:11.5px;color:#524331;margin-bottom:6px">
            Hoàn thành đúng hạn tăng mạnh <b>Hảo Cảm NPC</b> & <b>Uy Tín Nghề</b>. Quá hạn sẽ bị trừ uy tín!
          </div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">
            ${accepted.length ? accepted.map(cardHtml).join('') : '<div class="ui-inspector-empty">Chưa nhận đơn đặt hàng nào.</div>'}
          </div>
        </section>
      </div>
    `;

    openPage(G, {
      id: 'commerce_commissions',
      icon: '📋',
      title: 'Thương Hội — Bảng Đơn Đặt Hàng',
      subtitle: `Đơn đặt trực tiếp từ cư dân & đại sư (Đan / Rèn / Nông / Ẩm Thực) · Tổng đơn bán: ${eco.totalSales || 0}`,
      theme: 'ink',
      tabs: getCommerceNavTabs(G),
      activeTab: 'commissions',
      onTab: (tabId) => {
        if (tabId === 'commissions') return;
        handleCommerceNavTab(G, tabId);
      },
      bodyHtml,
      footerLeftHtml: `<span class="ui-hk-hint">Bảng đơn tự làm mới mỗi ngày mới theo Đồng Hồ Thế Giới</span>`,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.onclick = (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.dataset.uiClose || b.dataset.uiBack || b.dataset.uitab) return;
          audio.playUI();
          if (b.dataset.acc) {
            const res = acceptCommission(G, b.dataset.acc);
            if (!res.ok) showToast(res.msg, 'error');
            render();
          } else if (b.dataset.turn) {
            const res = turnInCommission(G, b.dataset.turn);
            if (!res.ok) showToast(res.msg, 'error');
            else showToast(`Hoàn thành đơn hàng! +${res.pay} Linh Thạch Hạ Phẩm`, 'success');
            render();
          }
        };
      },
    });
  };
  render();
}
