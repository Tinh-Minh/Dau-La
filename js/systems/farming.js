import { openPage, closeAllPages, showToast } from '../core/uiManager.js';
import { makeMaterial, addItemToBag } from '../config/items.js';
import { audio } from '../core/audio.js';

export const CROP_DEFS = {
  // Branch 1: Everyday Produce (fast, steady profit, cooking & NPC gifts)
  jade_rice: {
    id: 'jade_rice', name: 'Lúa Ngọc', branch: 'produce', seedPrice: 12,
    growSec: 45, yieldKind: 'crop_jade_rice', yieldQty: 2, bonusHerb: null,
    desc: 'Lớn nhanh (45s), thu hoạch Lúa Ngọc dùng nấu Mì Trường Thọ hoặc bán chợ.',
  },
  spirit_cabbage: {
    id: 'spirit_cabbage', name: 'Cải Tiên', branch: 'produce', seedPrice: 15,
    growSec: 60, yieldKind: 'crop_spirit_cabbage', yieldQty: 2, bonusHerb: null,
    desc: 'Rau linh tươi mát (60s), bán rất chạy tại sạp Chợ Trời.',
  },
  spirit_melon: {
    id: 'spirit_melon', name: 'Dưa Hấu Linh', branch: 'produce', seedPrice: 28,
    growSec: 90, yieldKind: 'crop_spirit_melon', yieldQty: 2, bonusHerb: null,
    desc: 'Quả ngọt giải nhiệt (90s), lời ổn định và tặng NPC rất thích.',
  },
  longjing_tea: {
    id: 'longjing_tea', name: 'Trà Long Tỉnh', branch: 'produce', seedPrice: 36,
    growSec: 120, yieldKind: 'crop_longjing_tea', yieldQty: 2, bonusHerb: null,
    desc: 'Lá trà quý (120s), nguyên liệu pha Trà Hoa Đào.',
  },
  sweet_peach: {
    id: 'sweet_peach', name: 'Đào Ngọt Tiên', branch: 'produce', seedPrice: 48,
    growSec: 150, yieldKind: 'crop_sweet_peach', yieldQty: 2, bonusHerb: null,
    desc: 'Đào chín mọng (150s), món khoái khẩu của Tiểu Nguyệt!',
  },
  // Branch 2: Rare Alchemy Herbs (connects directly to Stage 1 Alchemy!)
  white_herb: {
    id: 'white_herb', name: 'Bạch Linh Thảo', branch: 'herb', seedPrice: 30,
    growSec: 90, yieldKind: 'crop_white_herb', yieldQty: 1, bonusHerb: 'herb_100',
    desc: 'Dược liệu sơ cấp (90s) — thu hoạch kèm Linh Thảo Trăm Năm cho Luyện Đan!',
  },
  blood_ginseng: {
    id: 'blood_ginseng', name: 'Huyết Sâm Trăm Năm', branch: 'herb', seedPrice: 68,
    growSec: 160, yieldKind: 'crop_blood_ginseng', yieldQty: 1, bonusHerb: 'herb_1000',
    desc: 'Dược liệu trung cấp (160s) — thu hoạch kèm Linh Thảo Ngàn Năm!',
  },
  ice_lotus: {
    id: 'ice_lotus', name: 'Băng Tâm Liên', branch: 'herb', seedPrice: 110,
    growSec: 220, yieldKind: 'crop_ice_lotus', yieldQty: 1, bonusHerb: 'herb_1000',
    desc: 'Sen băng quý hiếm (220s) — dùng Luyện Đan hoặc tặng NPC tăng mạnh Hảo Cảm.',
  },
  phoenix_grass: {
    id: 'phoenix_grass', name: 'Phượng Vĩ Thảo Ngàn Năm', branch: 'herb', seedPrice: 185,
    growSec: 300, yieldKind: 'crop_phoenix_grass', yieldQty: 1, bonusHerb: 'herb_10000',
    desc: 'Tiên thảo cực phẩm (300s) — thu hoạch kèm Tiên Thảo Vạn Năm luyện Thần Đan!',
  },
};

export const CROP_LIST = Object.values(CROP_DEFS);

export function ensureFarmState(P) {
  if (!P.homestead) {
    P.homestead = {
      landTier: 0,
      houseTier: 0,
      plots: [],
      seeds: { jade_rice: 3, white_herb: 2 },
      livestock: { chickens: 0, chickenFedAt: 0, koi: 0, koiFedAt: 0 },
      decor: [
        { id: 'dec_1', kind: 'tea_table', x: 520, y: 470, label: 'Bàn Trà Đá' },
      ],
    };
  }
  if (!P.homestead.seeds || typeof P.homestead.seeds !== 'object') {
    P.homestead.seeds = { jade_rice: 3, white_herb: 2 };
  }
  if (!Array.isArray(P.homestead.plots)) P.homestead.plots = [];
  if (!P.homestead.livestock) {
    P.homestead.livestock = { chickens: 0, chickenFedAt: 0, koi: 0, koiFedAt: 0 };
  }
  return P.homestead;
}

export function getUnlockedPlotCount(houseTier = 0) {
  if (houseTier >= 4) return 24;
  if (houseTier >= 3) return 18;
  if (houseTier >= 2) return 12;
  if (houseTier >= 1) return 6;
  return 0;
}

export function syncFarmPlots(P) {
  const hs = ensureFarmState(P);
  const count = getUnlockedPlotCount(hs.houseTier || 0);
  while (hs.plots.length < count) {
    hs.plots.push({
      state: 'empty', // empty | tilled | planted
      cropId: null,
      plantedAt: 0,
      growSec: 60,
      watered: false,
    });
  }
  return hs.plots;
}

export function getPlotProgress(plot, nowMs = Date.now()) {
  if (!plot || plot.state !== 'planted' || !plot.cropId) {
    return { stage: -1, progress: 0, ready: false, remSec: 0 };
  }
  const effectiveSec = Math.max(10, (plot.growSec || 60) * (plot.watered ? 0.70 : 1.0));
  const elapsed = Math.max(0, (nowMs - (plot.plantedAt || nowMs)) / 1000);
  const progress = Math.min(1, elapsed / effectiveSec);
  let stage = 0;
  if (progress >= 1) stage = 3;
  else if (progress >= 0.60) stage = 2;
  else if (progress >= 0.25) stage = 1;
  else stage = 0;
  return {
    stage,
    progress,
    ready: progress >= 1,
    remSec: Math.max(0, Math.ceil(effectiveSec - elapsed)),
  };
}

export function getPlotSpriteKey(plot, nowMs = Date.now()) {
  const p = getPlotProgress(plot, nowMs);
  if (p.stage < 0) return null;
  return `crop_stage_${p.stage}`;
}

export function tillPlot(P, plotIdx) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot) return { ok: false, error: 'Ô đất chưa mở khóa.' };
  if (plot.state !== 'empty') return { ok: false, error: 'Ô đất này đã được cuốc hoặc đang có cây.' };
  plot.state = 'tilled';
  plot.watered = false;
  audio.playSwing?.();
  return { ok: true, plot };
}

export function plantSeedOnPlot(P, plotIdx, cropId, nowMs = Date.now()) {
  const hs = ensureFarmState(P);
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  const def = CROP_DEFS[cropId];
  if (!plot || !def) return { ok: false, error: 'Ô đất hoặc hạt giống không hợp lệ.' };
  if (plot.state === 'empty') plot.state = 'tilled';
  if (plot.state !== 'tilled') return { ok: false, error: 'Ô đất này đang trồng cây khác.' };
  if ((hs.seeds[cropId] || 0) <= 0) return { ok: false, error: `Bạn đã hết hạt giống ${def.name}.` };

  hs.seeds[cropId] -= 1;
  plot.state = 'planted';
  plot.cropId = cropId;
  plot.plantedAt = nowMs;
  plot.growSec = def.growSec;
  plot.watered = false;
  audio.playPickup?.();
  return { ok: true, plot, def };
}

export function waterPlot(P, plotIdx) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Hãy gieo hạt trước khi tưới nước.' };
  if (plot.watered) return { ok: false, error: 'Ô đất này đã được tưới ẩm rồi.' };
  plot.watered = true;
  audio.playSkill?.();
  return { ok: true, plot };
}

export function harvestPlot(P, plotIdx, nowMs = Date.now()) {
  const plots = syncFarmPlots(P);
  const plot = plots[plotIdx];
  if (!plot || plot.state !== 'planted') return { ok: false, error: 'Ô đất chưa có cây trồng.' };
  const prog = getPlotProgress(plot, nowMs);
  if (!prog.ready) return { ok: false, error: `Cây chưa chín (còn ${prog.remSec}s).` };

  const def = CROP_DEFS[plot.cropId];
  const harvested = [];
  if (def) {
    const mainItem = makeMaterial(def.yieldKind, def.yieldQty || 1);
    addItemToBag(P, mainItem);
    harvested.push(`${def.yieldQty || 1}× ${mainItem.n}`);
    if (def.bonusHerb) {
      const herb = makeMaterial(def.bonusHerb, 1);
      addItemToBag(P, herb);
      harvested.push(`1× ${herb.n}`);
    }
  }
  plot.state = 'empty';
  plot.cropId = null;
  plot.plantedAt = 0;
  plot.watered = false;
  audio.playLevelUp?.();
  return { ok: true, harvested };
}

export function buySeed(P, cropId, qty = 1, discount = 1.0) {
  const hs = ensureFarmState(P);
  const def = CROP_DEFS[cropId];
  if (!def || qty < 1) return { ok: false, error: 'Hạt giống không hợp lệ.' };
  const cost = Math.max(1, Math.round(def.seedPrice * qty * discount));
  if ((P.gold || 0) < cost) return { ok: false, error: `Không đủ ${cost} Linh Thạch.` };
  P.gold -= cost;
  hs.seeds[cropId] = (hs.seeds[cropId] || 0) + qty;
  audio.playPickup?.();
  return { ok: true, cost, count: hs.seeds[cropId] };
}

// Livestock: Spirit Chicken (eggs every 90s) & Spirit Koi (pearls every 120s)
export function buyLivestock(P, type) {
  const hs = ensureFarmState(P);
  if ((hs.houseTier || 0) < 2) return { ok: false, error: 'Cần nâng cấp lên Thanh Trúc Mộc Ốc (Cấp 2) để mở chuồng linh thú!' };
  if (type === 'chicken') {
    if ((hs.livestock.chickens || 0) >= 4) return { ok: false, error: 'Chuồng Gà Linh đã đủ tối đa 4 con.' };
    if (P.gold < 120) return { ok: false, error: 'Cần 120 Linh Thạch để mua 1 Gà Linh.' };
    P.gold -= 120;
    hs.livestock.chickens = (hs.livestock.chickens || 0) + 1;
    if (!hs.livestock.chickenFedAt) hs.livestock.chickenFedAt = Date.now();
    return { ok: true, msg: `Đã nuôi thêm 1 Gà Linh (${hs.livestock.chickens}/4)!` };
  }
  if (type === 'koi') {
    if ((hs.livestock.koi || 0) >= 4) return { ok: false, error: 'Ao Cá Koi đã đủ tối đa 4 con.' };
    if (P.gold < 180) return { ok: false, error: 'Cần 180 Linh Thạch để thả 1 Cá Koi Linh Thủy.' };
    P.gold -= 180;
    hs.livestock.koi = (hs.livestock.koi || 0) + 1;
    if (!hs.livestock.koiFedAt) hs.livestock.koiFedAt = Date.now();
    return { ok: true, msg: `Đã thả thêm 1 Cá Koi Linh Thủy (${hs.livestock.koi}/4)!` };
  }
  return { ok: false, error: 'Loại vật nuôi không hợp lệ.' };
}

export function harvestLivestock(P, type, nowMs = Date.now()) {
  const hs = ensureFarmState(P);
  const lv = hs.livestock;
  if (type === 'chicken') {
    if (!lv.chickens) return { ok: false, error: 'Chưa có Gà Linh trong chuồng.' };
    const elapsed = (nowMs - (lv.chickenFedAt || 0)) / 1000;
    if (elapsed < 90) return { ok: false, error: `Gà Linh đang ấp trứng (còn ${Math.ceil(90 - elapsed)}s).` };
    lv.chickenFedAt = nowMs;
    const item = makeMaterial('spirit_egg', lv.chickens);
    addItemToBag(P, item);
    audio.playPickup?.();
    return { ok: true, msg: `Thu hoạch ${lv.chickens}× Trứng Linh Kê!` };
  }
  if (type === 'koi') {
    if (!lv.koi) return { ok: false, error: 'Chưa thả Cá Koi trong ao nhà.' };
    const elapsed = (nowMs - (lv.koiFedAt || 0)) / 1000;
    if (elapsed < 120) return { ok: false, error: `Cá Koi đang kết ngọc (còn ${Math.ceil(120 - elapsed)}s).` };
    lv.koiFedAt = nowMs;
    const item = makeMaterial('spirit_pearl', lv.koi);
    addItemToBag(P, item);
    audio.playPickup?.();
    return { ok: true, msg: `Thu hoạch ${lv.koi}× Ngọc Trai Linh Thủy!` };
  }
  return { ok: false, error: 'Không hợp lệ.' };
}

export function openSeedShopUI(G, discount = 1.0, onBack = null) {
  const render = () => {
    const hs = ensureFarmState(G.P);
    const herbs = CROP_LIST.filter((c) => c.branch === 'herb');
    const foods = CROP_LIST.filter((c) => c.branch !== 'herb');

    const renderRow = (c) => {
      const price = Math.max(1, Math.round(c.seedPrice * discount));
      const owned = hs.seeds[c.id] || 0;
      return `<div class="ui-city-item" style="border-left:3px solid ${c.branch === 'herb' ? '#26a69a' : '#ffb300'}">
        <div class="ui-city-info">
          <div class="ui-city-name">${c.name} <span style="font-size:11.5px;color:#524331">(Đang có: ${owned})</span></div>
          <div class="ui-city-sub">${c.desc}</div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button type="button" class="ui-btn ui-btn-xs ui-btn-jade buy-seed-btn" data-id="${c.id}" data-qty="1">Mua 1 (${price} LT)</button>
          <button type="button" class="ui-btn ui-btn-xs ui-btn-gold buy-seed-btn" data-id="${c.id}" data-qty="5">×5 (${price * 5} LT)</button>
        </div>
      </div>`;
    };

    openPage(G, {
      id: 'farming_seed_shop',
      icon: '🌱',
      title: 'Cửa Hàng Hạt Giống — Bác Nông Dân',
      subtitle: discount < 1 ? 'Ưu đãi Hảo Cảm: Giảm 10% toàn bộ hạt giống!' : 'Dược liệu Luyện Đan & Nông sản Nấu Ăn',
      theme: 'ink',
      isSubPage: !!onBack,
      onBack: onBack || null,
      bodyHtml: `
        <div class="ui-grid-2-eq">
          <section class="ui-panel">
            <div class="ui-panel-title">🌿 Hạt Giống Dược Liệu (${herbs.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${herbs.map(renderRow).join('')}</div>
          </section>
          <section class="ui-panel">
            <div class="ui-panel-title">🌾 Hạt Giống Nông Sản (${foods.length})</div>
            <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${foods.map(renderRow).join('')}</div>
          </section>
        </div>
      `,
      footerRightHtml: `${onBack ? '<button type="button" id="seedBackBtn" class="ui-btn ui-btn-sec">← Quay lại</button>' : ''}<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        pageEl.querySelectorAll('.buy-seed-btn').forEach((b) => {
          b.onclick = () => {
            const res = buySeed(G.P, b.dataset.id, +b.dataset.qty, discount);
            if (!res.ok) showToast(res.error, 'error');
            else {
              showToast(`Đã mua ${b.dataset.qty}× hạt ${CROP_DEFS[b.dataset.id].name} (-${res.cost} LT).`, 'success');
              G.autoSave();
            }
            render();
          };
        });
        const bk = pageEl.querySelector('#seedBackBtn');
        if (bk && onBack) bk.onclick = () => onBack();
      },
    });
  };
  render();
}

export function openPlotActionModal(G, plotIdx) {
  const render = () => {
    const hs = ensureFarmState(G.P);
    const plots = syncFarmPlots(G.P);
    const plot = plots[plotIdx];
    if (!plot) return;

    let bodyHtml = '';
    if (plot.state === 'empty') {
      bodyHtml = `
        <section class="ui-panel" style="max-width:560px;margin:0 auto">
          <div class="ui-panel-title">⛏️ Ô Đất #${plotIdx + 1} — Chưa Khai Khẩn</div>
          <div style="font-size:13px;color:#524331;margin-bottom:14px">Ô đất #${plotIdx + 1} đang để trống. Hãy cuốc đất tơi xốp để chuẩn bị gieo hạt!</div>
          <button type="button" id="farmTillBtn" class="ui-btn ui-btn-gold" style="width:100%;max-width:none">⛏️ Cuốc Đất Ô #${plotIdx + 1}</button>
        </section>
      `;
    } else if (plot.state === 'tilled') {
      const avail = CROP_LIST.filter((c) => (hs.seeds[c.id] || 0) > 0);
      const listHtml = avail.length
        ? avail.map((c) => `<div class="ui-city-item">
            <div class="ui-city-info">
              <div class="ui-city-name">${c.name}</div>
              <div class="ui-city-sub">Thời gian lớn: ${c.growSec}s · Đang có: ${hs.seeds[c.id]} hạt</div>
            </div>
            <button type="button" class="ui-btn ui-btn-xs ui-btn-jade plant-seed-btn" data-id="${c.id}">Gieo hạt</button>
          </div>`).join('')
        : '<div class="ui-inspector-empty">Bạn chưa có hạt giống nào! Hãy mua hạt giống ngay bên dưới.</div>';
      bodyHtml = `
        <section class="ui-panel" style="max-width:680px;margin:0 auto;height:100%">
          <div class="ui-panel-title">🌱 Chọn Hạt Giống Gieo Vào Ô #${plotIdx + 1}</div>
          <div class="ui-scroll" style="display:flex;flex-direction:column;gap:8px">${listHtml}</div>
          <div style="margin-top:10px">
            <button type="button" id="farmOpenShopBtn" class="ui-btn ui-btn-gold" style="width:100%;max-width:none">🛒 Mua thêm Hạt Giống</button>
          </div>
        </section>
      `;
    } else {
      const def = CROP_DEFS[plot.cropId];
      const prog = getPlotProgress(plot);
      const stageNames = ['Hạt Mầm (1/4)', 'Cây Non (2/4)', 'Ra Hoa (3/4)', 'Chín Rộ Phát Sáng (4/4)!'];
      bodyHtml = `
        <section class="ui-panel" style="max-width:600px;margin:0 auto">
          <div class="ui-panel-title">🌿 ${def ? def.name : 'Cây Trồng'} — ${stageNames[prog.stage]}</div>
          <div style="font-size:13px;color:#524331;margin-bottom:10px">
            Trạng thái đất: ${plot.watered ? '<b style="color:#1B5599">💧 Đã tưới ẩm (-30% thời gian)</b>' : 'Khô ráo (tưới nước để lớn nhanh hơn 30%)'}
          </div>
          <div style="background:#F3E7C9;border:1px solid rgba(212,175,55,0.35);border-radius:3px;height:16px;overflow:hidden;margin-bottom:14px">
            <div style="width:${Math.round(prog.progress * 100)}%;height:100%;background:linear-gradient(90deg,#66bb6a,#ffd54f)"></div>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            ${!plot.watered && !prog.ready ? '<button type="button" id="farmWaterBtn" class="ui-btn ui-btn-gold" style="flex:1">💧 Tưới Nước (-30% thời gian)</button>' : ''}
            ${prog.ready ? '<button type="button" id="farmHarvestBtn" class="ui-btn ui-btn-jade" style="flex:1">✨ Thu Hoạch Ngay!</button>' : `<div style="flex:1;text-align:center;font-size:13px;color:#9A6300;padding:8px">⏳ Còn <b>${prog.remSec}</b> giây nữa chín</div>`}
          </div>
        </section>
      `;
    }

    openPage(G, {
      id: `farming_plot_${plotIdx}`,
      icon: '🌾',
      title: `Nông Trại Gia Viên — Ô Đất #${plotIdx + 1}`,
      subtitle: 'Cuốc đất · Gieo hạt · Tưới nước · Thu hoạch dược liệu & nông sản',
      theme: 'ink',
      bodyHtml,
      footerRightHtml: `<button type="button" class="ui-btn ui-btn-sec" data-page-close="1">Đóng (ESC)</button>`,
      onMount: (pageEl) => {
        const tillBtn = pageEl.querySelector('#farmTillBtn');
        if (tillBtn) tillBtn.onclick = () => { tillPlot(G.P, plotIdx); G.autoSave(); render(); };

        const shopBtn = pageEl.querySelector('#farmOpenShopBtn');
        if (shopBtn) shopBtn.onclick = () => openSeedShopUI(G, 1.0, () => openPlotActionModal(G, plotIdx));

        pageEl.querySelectorAll('.plant-seed-btn').forEach((b) => {
          b.onclick = () => {
            const res = plantSeedOnPlot(G.P, plotIdx, b.dataset.id);
            if (res.ok) { showToast(`Đã gieo ${res.def.name} vào ô #${plotIdx + 1}!`, 'success'); G.autoSave(); }
            render();
          };
        });

        const waterBtn = pageEl.querySelector('#farmWaterBtn');
        if (waterBtn) waterBtn.onclick = () => { waterPlot(G.P, plotIdx); showToast('💧 Đã tưới nước! Thời gian chín giảm 30%.', 'success'); G.autoSave(); render(); };

        const harvBtn = pageEl.querySelector('#farmHarvestBtn');
        if (harvBtn) harvBtn.onclick = () => {
          const res = harvestPlot(G.P, plotIdx);
          if (res.ok) {
            showToast(`✨ Thu hoạch thành công: ${res.harvested.join(' + ')}!`, 'success', 3500);
            G.say(`✨ Thu hoạch thành công: ${res.harvested.join(' + ')}!`, 3.5);
            G.autoSave();
            closeAllPages(G);
          }
        };
      },
    });
  };
  render();
}
