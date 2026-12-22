// Main-Screen Quick-Use Bar (4 Slots: Rods, Seeds, Pills, Furnaces)
// Items bought from shops go into Bag first; players can pin them here for 1-tap equip/use!

import { audio } from '../core/audio.js';
import { equipFishingRodById, getActiveFishingRod, startFishingMiniGame } from './lifeSkills.js';
import { plantSeedOnPlot, getTotalSeedCount } from './farming.js';
import { useCraftedPill } from './alchemy.js';
import { FURNACES_32_BY_ID } from '../config/furnaces.js';
import { findDivineFurnaceHolder } from './companionAlchemy.js';
import { getPlotCoords } from './homestead.js';
import { syncFarmPlots } from './farming.js';

export const QUICK_SLOT_COUNT = 4;

export function ensureQuickSlots(P) {
  if (!P) return [null, null, null, null];
  if (!Array.isArray(P.quickSlots) || P.quickSlots.length !== QUICK_SLOT_COUNT) {
    const prev = Array.isArray(P.quickSlots) ? P.quickSlots : [];
    P.quickSlots = [prev[0] || null, prev[1] || null, prev[2] || null, prev[3] || null];
  }
  return P.quickSlots;
}

export function isItemQuickAssignable(it) {
  if (!it) return false;
  return (
    it.kind === 'fishing_rod' ||
    it.kind === 'seed' ||
    it.kind === 'furnace' ||
    it.s === 'consumable' ||
    it.isCraftedPill ||
    it.kind === 'crafted_pill' ||
    it.kind === 'hp_pill' ||
    it.kind === 'mp_pill'
  );
}

export function pinBagItemToQuickSlot(P, bagIdx, slotIdx = -1) {
  if (!P || !Array.isArray(P.bag)) return { ok: false, error: 'Túi đồ trống.' };
  const it = P.bag[bagIdx];
  if (!it) return { ok: false, error: 'Không tìm thấy vật phẩm.' };
  if (!isItemQuickAssignable(it)) {
    return { ok: false, error: 'Chỉ gắn nhanh được Cần câu, Hạt giống, Đan dược hoặc Đan Lô!' };
  }
  const slots = ensureQuickSlots(P);
  let target = slotIdx;
  if (target < 0 || target >= QUICK_SLOT_COUNT) {
    target = slots.findIndex((s) => !s);
    if (target < 0) target = 0;
  }
  slots[target] = {
    label: (it.n || 'Vật phẩm').replace(/^Hạt Giống\s+/i, '').slice(0, 10),
    fullName: it.n || 'Vật phẩm',
    kind: it.kind || it.s || 'consumable',
    rodId: it.rodId || null,
    cropId: it.cropId || null,
    furnaceId: it.furnaceId || null,
    itemName: it.n || '',
    icon: it.icon || (it.kind === 'fishing_rod' ? 'ico_fishing_rod' : null),
  };
  return { ok: true, slotIdx: target, slot: slots[target] };
}

export function unpinQuickSlot(P, slotIdx) {
  const slots = ensureQuickSlots(P);
  if (slotIdx < 0 || slotIdx >= QUICK_SLOT_COUNT) return false;
  slots[slotIdx] = null;
  return true;
}

export function triggerQuickSlot(G, slotIdx) {
  if (!G || !G.P) return false;
  const P = G.P;
  const slots = ensureQuickSlots(P);
  const slot = slots[slotIdx];
  if (!slot) {
    G.say?.(`Ô nhanh #${slotIdx + 1} trống — mở Túi Đồ (I) chọn Cần câu / Hạt giống / Đan rồi bấm "📌 Gắn ô nhanh"!`, 3.2);
    return false;
  }

  // 1. Fishing Rod quick-equip
  if (slot.kind === 'fishing_rod' && slot.rodId) {
    const idx = P.bag.findIndex((x) => x.kind === 'fishing_rod' && x.rodId === slot.rodId);
    if (idx < 0 && getActiveFishingRod(P).id !== slot.rodId) {
      G.say?.(`Không còn [${slot.fullName}] trong Túi Đồ!`, 2.8);
      return false;
    }
    const r = equipFishingRodById(P, slot.rodId);
    if (r.ok) {
      audio.playPickup?.();
      G.say?.(`🎣 Đã trang bị nhanh [${r.rod.name}]!`, 2.4);
      G.autoSave?.();
      syncQuickUseBar(G, true);
      return true;
    }
    G.say?.(r.error, 2.8);
    return false;
  }

  // 2. Seed quick-plant
  if (slot.kind === 'seed' && slot.cropId) {
    const cnt = getTotalSeedCount(P, slot.cropId);
    if (cnt <= 0) {
      G.say?.(`Đã hết ${slot.fullName}!`, 2.5);
      return false;
    }
    if (G.inHomestead) {
      const plots = syncFarmPlots(P);
      let best = -1, bestD = 92;
      for (let i = 0; i < plots.length; i++) {
        const c = getPlotCoords(i);
        const d = Math.hypot(P.x - c.x, P.y - c.y);
        if (d < bestD && (plots[i].state === 'empty' || plots[i].state === 'tilled')) {
          bestD = d;
          best = i;
        }
      }
      if (best >= 0) {
        const res = plantSeedOnPlot(P, best, slot.cropId);
        if (res.ok) {
          G.say?.(`🌱 Gieo nhanh ${res.def.name} vào ô #${best + 1}! (Còn ${getTotalSeedCount(P, slot.cropId)} hạt)`, 3);
          G.autoSave?.();
          syncQuickUseBar(G, true);
          return true;
        }
      }
      G.say?.('Hãy đứng gần ô đất trống trong Gia Viên để gieo nhanh!', 2.6);
      return false;
    }
    G.say?.(`🌱 Đang có ${cnt}× ${slot.fullName}. Về Gia Viên lại gần ô đất để gieo nhanh!`, 3);
    return false;
  }

  // 3. Furnace quick-equip
  if (slot.kind === 'furnace' && slot.furnaceId) {
    const f = FURNACES_32_BY_ID[slot.furnaceId];
    if (!f) return false;
    const ownsFurnace = P.furnaceId === f.id
      || (Array.isArray(P.bag) && P.bag.some((x) => x && x.kind === 'furnace' && x.furnaceId === f.id))
      || (Array.isArray(P.ownedFurnaces) && P.ownedFurnaces.includes(f.id));
    if (!ownsFurnace) {
      G.say?.(`Không còn Đan Lô [${f.name}] trong sở hữu!`, 2.8);
      return false;
    }
    const holder = findDivineFurnaceHolder(P, f.id, 'player');
    if (holder) {
      G.say?.(`🔒 Đan Lô Cấp Thần [${f.name}] đang được ${holder.name} trang bị! Hãy đổi lò cho ${holder.name} trước.`, 3.8);
      return false;
    }
    P.furnaceId = f.id;
    audio.playPickup?.();
    G.say?.(`🔥 Đã đổi nhanh sang Đan Lô [${f.name}]!`, 2.8);
    G.autoSave?.();
    syncQuickUseBar(G, true);
    return true;
  }

  // 4. Consumable / Crafted Pill quick-use
  const idx = P.bag.findIndex((x) => x && (x.n === slot.itemName || (slot.kind && x.kind === slot.kind && x.n === slot.fullName)));
  if (idx < 0) {
    G.say?.(`Không còn [${slot.fullName}] trong Túi Đồ!`, 2.5);
    return false;
  }
  const it = P.bag[idx];
  if (it.isCraftedPill || it.kind === 'crafted_pill') {
    const ok = useCraftedPill(G, it);
    if (!ok) return false;
  } else if (it.kind === 'hp_pill') {
    const h = Math.round(P.mhp * 0.30);
    P.hp = Math.min(P.mhp, P.hp + h);
    audio.playHeal?.();
    G.say?.(`Dùng nhanh ${it.n} (+${h} HP).`, 2.2);
  } else if (it.kind === 'mp_pill') {
    const m = Math.round(P.mmp * 0.35);
    P.mp = Math.min(P.mmp, P.mp + m);
    audio.playHeal?.();
    G.say?.(`Dùng nhanh ${it.n} (+${m} MP).`, 2.2);
  } else if (it.kind === 'tuvi_pill') {
    G.gainXP?.(40);
    audio.playHeal?.();
    G.say?.(`Dùng nhanh ${it.n} (+40 Tu Vi).`, 2.5);
  } else if (it.kind === 'xp_scroll') {
    G.gainXP?.(120);
    audio.playHeal?.();
    G.say?.(`Lĩnh ngộ nhanh ${it.n} (+120 Tu Vi)!`, 2.8);
  } else {
    G.say?.(`Mở Túi Đồ (I) để sử dụng ${it.n}.`, 2.4);
    return false;
  }
  it.stack = (it.stack || 1) - 1;
  if (it.stack <= 0) P.bag.splice(idx, 1);
  G.autoSave?.();
  syncQuickUseBar(G, true);
  return true;
}

let _lastQuickSig = '';
export function syncQuickUseBar(G, force = false) {
  if (typeof document === 'undefined' || !G || !G.P) return;
  const bar = document.getElementById('quickUseBar');
  if (!bar) return;
  const P = G.P;
  const slots = ensureQuickSlots(P);
  const activeRod = getActiveFishingRod(P);

  const states = slots.map((s, i) => {
    if (!s) return { i, empty: true, lbl: 'Trống', count: '', active: false, title: `Ô nhanh #${i + 1} trống — mở Túi Đồ (I) để gắn` };
    let count = '';
    let active = false;
    if (s.kind === 'fishing_rod') {
      active = activeRod.id === s.rodId;
      const own = P.bag.some((x) => x.kind === 'fishing_rod' && x.rodId === s.rodId) || active;
      count = active ? '✓' : (own ? '1' : '0');
    } else if (s.kind === 'seed') {
      count = String(getTotalSeedCount(P, s.cropId));
    } else if (s.kind === 'furnace') {
      active = P.furnaceId === s.furnaceId;
      const own = active
        || (Array.isArray(P.bag) && P.bag.some((x) => x && x.kind === 'furnace' && x.furnaceId === s.furnaceId))
        || (Array.isArray(P.ownedFurnaces) && P.ownedFurnaces.includes(s.furnaceId));
      count = active ? '✓' : (own ? '1' : '0');
    } else {
      const n = P.bag.filter((x) => x && x.n === s.fullName).reduce((sum, x) => sum + (x.stack || 1), 0);
      count = String(n);
    }
    return { i, empty: false, lbl: s.label, count, active, title: `${s.fullName} — Nhấn để dùng/trang bị nhanh` };
  });

  const sig = JSON.stringify(states);
  if (!force && sig === _lastQuickSig) return;
  _lastQuickSig = sig;

  const btns = bar.querySelectorAll('button[data-qslot]');
  btns.forEach((b) => {
    const idx = +b.dataset.qslot;
    const st = states[idx];
    if (!st) return;
    b.classList.toggle('is-empty', st.empty);
    b.classList.toggle('is-active', !!st.active);
    b.title = st.title;
    const lblEl = b.querySelector('.qs-lbl');
    const cntEl = b.querySelector('.qs-cnt');
    if (lblEl) lblEl.textContent = st.lbl;
    if (cntEl) cntEl.textContent = st.count;
  });
}

export function bindQuickUseBar(G) {
  if (typeof document === 'undefined') return;
  const bar = document.getElementById('quickUseBar');
  if (!bar || bar.dataset.bound === '1') return;
  bar.dataset.bound = '1';
  bar.querySelectorAll('button[data-qslot]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      audio.playUI?.();
      triggerQuickSlot(G, +b.dataset.qslot);
    });
  });
}

