// ============================================================================
// LOCALHOST-ONLY F9 MAP LAYOUT EDITOR (`js/dev/mapLayoutEditor.js`)
//
// STRICT SECURITY GATE:
//   - Only activates when `window.location.hostname` is `localhost` or `127.0.0.1`.
//   - 100% hidden & inert on Live Cloudflare Pages (`dau-tu-dai-luc.pages.dev`).
//
// Features:
//   - Toggle with `F9` or URL query `?editor=1`
//   - Click-select any Building, City Gate, Diorama, Prop, or NPC on Canvas
//   - Left-click drag `(x, y)` in real time (pauses player movement while dragging)
//   - Wheel or `[` / `]` to adjust `scale` by ±0.05
//   - `F` to toggle `flipX`, `Delete`/`Backspace` to hide (`hidden: true`), `Ctrl+Z` undo
//   - `G` to toggle Geometry Audit Overlay (Blue=Water, Yellow=Roads, Red=Buildings, Green=NPCs)
//   - Save Local Draft, Export full `mapLayoutOverrides.js`, Copy JSON, Clear Local Draft
// ============================================================================

import { BUILDINGS, NPCS, REGIONS } from '../config/worldData.js';
import { HIDDEN_NPCS } from '../config/hiddenQuests.js';
import {
  getWorldParadiseScenery,
  rebuildWorldParadiseSpatialIndex,
} from '../world/worldSceneryLayouts.js';
import { getGeometryAuditPrimitives, PLACEMENT_MARGINS } from '../world/sceneryPlacementRules.js';
import {
  isLocalEditorHost,
  resolveActiveMapId,
  getActiveMapLayoutOverrides,
  writeLocalDraftOverrides,
  clearLocalDraftOverrides,
  applyLayoutOverridesToItems,
  generateOverridesModuleSource,
} from '../data/mapLayoutOverrides.js';
import { getSectScenery, getHomesteadScenery } from '../render/privateMaps.js';
import { clearClickToMoveTarget } from '../systems/locomotion8Dir.js';

let _editorInstance = null;

function getItemBounds(item) {
  if (!item) return null;
  const type = item._editorType || 'PROP';
  if (type === 'BUILDING') {
    return {
      left: item.x,
      top: item.y,
      w: item.w || 120,
      h: item.h || 90,
      anchorX: item.x + (item.w || 120) * 0.5,
      anchorY: item.y + (item.h || 90),
    };
  }
  if (type === 'NPC') {
    return {
      left: item.x - 28,
      top: item.y - 44,
      w: 56,
      h: 66,
      anchorX: item.x,
      anchorY: item.y + 22,
    };
  }
  const w = item.w || item.drawW || 96;
  const h = item.h || item.drawH || 96;
  const baseY = item.drawH != null && item.w == null
    ? item.y + (item.kind === 'mountain' ? 32 : item.kind === 'giant_tree' ? 24 : 18)
    : item.y;
  return {
    left: item.x - w * 0.5,
    top: baseY - h,
    w,
    h,
    anchorX: item.x,
    anchorY: baseY,
  };
}

function resolveItemMapId(G, item) {
  if (item && item._originMapId) return item._originMapId;
  if (G.inHomestead) return 'private_homestead';
  if (G.inSect) return 'private_sect';
  const tt = REGIONS[0]?.cityRect;
  const cx = item._editorType === 'BUILDING' ? item.x + (item.w || 0) * 0.5 : item.x;
  const cy = item._editorType === 'BUILDING' ? item.y + (item.h || 0) * 0.5 : item.y;
  if (tt && cx >= tt.x && cx <= tt.x + tt.w && cy >= tt.y && cy <= tt.y + tt.h) {
    return 'thien_thanh';
  }
  const rid = item.regionId ?? Math.max(0, Math.min(9, Math.floor(cx / 24000) + Math.floor(cy / 24000) * 5));
  return `region_${rid}`;
}

function collectEditablePools(G) {
  if (G.inHomestead) {
    const hs = getHomesteadScenery();
    applyLayoutOverridesToItems('private_homestead', hs, 'PROP');
    return [{ items: hs, mapId: 'private_homestead' }];
  }
  if (G.inSect) {
    const sm = getSectScenery();
    applyLayoutOverridesToItems('private_sect', sm, 'PROP');
    return [{ items: sm, mapId: 'private_sect' }];
  }
  const bundle = getWorldParadiseScenery();
  return [
    { items: bundle.props || [] },
    { items: BUILDINGS || [] },
    { items: NPCS || [] },
    { items: (HIDDEN_NPCS || []).filter((h) => h && !h.celestial) },
    { items: G.props || [] },
  ];
}

function ensureItemBase(item) {
  if (!item._baseLayout) {
    item._baseLayout = {
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      drawW: item.drawW,
      drawH: item.drawH,
      scale: item.scale ?? 1,
      flipX: Boolean(item.flipX),
      hidden: Boolean(item.hidden),
    };
  }
  if (!item.id) {
    const sp = item.sprite || item.nm || item.name || 'obj';
    item.id = `${(item._editorType || 'prop').toLowerCase()}_${sp}_${Math.round(item.x)}_${Math.round(item.y)}`;
  }
}

function applyItemScale(item, nextScale) {
  ensureItemBase(item);
  const clamped = Math.max(0.25, Math.min(3.0, Math.round(nextScale * 100) / 100));
  const base = item._baseLayout;
  item.scale = clamped;
  const ratio = clamped / (base.scale || 1);
  if (Number.isFinite(base.w)) item.w = Math.max(8, Math.round(base.w * ratio));
  if (Number.isFinite(base.h)) item.h = Math.max(8, Math.round(base.h * ratio));
  if (Number.isFinite(base.drawW)) item.drawW = Math.max(8, Math.round(base.drawW * ratio));
  if (Number.isFinite(base.drawH)) item.drawH = Math.max(8, Math.round(base.drawH * ratio));
}

function snapshotItem(item) {
  ensureItemBase(item);
  return {
    x: Math.round(item.x),
    y: Math.round(item.y),
    scale: Number((item.scale ?? 1).toFixed(2)),
    flipX: Boolean(item.flipX),
    hidden: Boolean(item.hidden),
  };
}

function restoreSnapshot(item, snap) {
  if (!item || !snap) return;
  item.x = Math.round(snap.x);
  item.y = Math.round(snap.y);
  applyItemScale(item, snap.scale);
  item.flipX = Boolean(snap.flipX);
  item.hidden = Boolean(snap.hidden);
}

/**
 * Initialize localhost-only F9 Map Layout Editor.
 * Returns `null` immediately on ANY non-localhost hostname (0 DOM, 0 listeners).
 */
export function initMapLayoutEditor(G, cv, getSize, { onSpatialMutated = null } = {}) {
  if (!isLocalEditorHost() || typeof document === 'undefined' || !cv) return null;
  if (_editorInstance) return _editorInstance;

  const state = {
    active: false,
    showGeometryOverlay: false,
    selected: null,
    selectedMapId: null,
    dragging: false,
    dragStartWorld: null,
    dragItemStart: null,
    dragBeforeSnap: null,
    undoStack: [],
    overrides: getActiveMapLayoutOverrides(),
  };

  G._mapEditor = state;

  const notifySpatial = () => {
    rebuildWorldParadiseSpatialIndex();
    if (typeof onSpatialMutated === 'function') onSpatialMutated();
  };

  const screenToWorld = (clientX, clientY) => {
    const rect = cv.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { VW, VH } = getSize();
    const zoom = Math.max(0.10, G.cam?.zoom || 1);
    const camCX = Math.floor(G.cam?.cx || G.P?.x || 460);
    const camCY = Math.floor(G.cam?.cy || G.P?.y || 460);
    return {
      x: camCX + (sx - Math.floor(VW / 2)) / zoom,
      y: camCY + (sy - Math.floor(VH / 2)) / zoom,
    };
  };

  const upsertOverrideForItem = (item) => {
    if (!item) return;
    ensureItemBase(item);
    const mapId = resolveItemMapId(G, item);
    if (!Array.isArray(state.overrides[mapId])) state.overrides[mapId] = [];
    const rec = {
      id: item.id,
      type: item._editorType || 'PROP',
      x: Math.round(item.x),
      y: Math.round(item.y),
      scale: Number((item.scale ?? 1).toFixed(2)),
      flipX: Boolean(item.flipX),
      hidden: Boolean(item.hidden),
    };
    const list = state.overrides[mapId];
    const idx = list.findIndex((r) => r.id === rec.id);
    if (idx >= 0) list[idx] = rec;
    else list.push(rec);
    state.selectedMapId = mapId;
  };

  const recordUndo = (item, beforeSnap) => {
    if (!item || !beforeSnap) return;
    state.undoStack.push({ item, before: beforeSnap });
    if (state.undoStack.length > 80) state.undoStack.shift();
  };

  const pickItemAt = (wx, wy) => {
    const pools = collectEditablePools(G);
    const hits = [];
    for (let pi = 0; pi < pools.length; pi++) {
      const items = pools[pi].items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it || it.hidden) continue;
        const b = getItemBounds(it);
        if (!b) continue;
        if (wx >= b.left - 8 && wx <= b.left + b.w + 8 && wy >= b.top - 8 && wy <= b.top + b.h + 8) {
          const area = Math.max(1, b.w * b.h);
          hits.push({ item: it, sortY: b.anchorY, area });
        }
      }
    }
    if (!hits.length) return null;
    // Prefer visually smaller / tighter or foreground items when overlapping
    hits.sort((a, b) => (b.sortY - a.sortY) * 0.4 + (a.area - b.area) * 0.0005);
    return hits[0].item;
  };

  // --- Floating Compact Control Panel (top-right, localhost ONLY!) ---
  const panel = document.createElement('div');
  panel.id = 'dtdlMapLayoutEditorPanel';
  panel.hidden = true;
  panel.style.cssText = [
    'position:fixed', 'top:10px', 'right:10px', 'z-index:99999',
    'width:274px', 'background:rgba(16,14,12,0.94)', 'color:#f5ebd6',
    'border:1.5px solid #c9a35a', 'border-radius:10px', 'padding:10px 11px',
    'font:600 12px/1.35 system-ui,-apple-system,sans-serif',
    'box-shadow:0 10px 28px rgba(0,0,0,0.65)', 'user-select:none',
  ].join(';');

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:7px;border-bottom:1px solid rgba(201,163,90,0.35);padding-bottom:6px;">
      <span style="color:#ffd54f;font-weight:800;font-size:12.5px;">🛠️ Map Layout Editor (F9)</span>
      <button type="button" data-ed-act="close" style="background:#3a2818;color:#ffe082;border:1px solid #c9a35a;border-radius:5px;padding:2px 7px;cursor:pointer;font-weight:700;">✕</button>
    </div>
    <div style="font-size:11px;color:#cbd5e1;margin-bottom:6px;">
      Bản đồ: <strong data-ed-el="mapId" style="color:#93c5fd;">—</strong>
    </div>
    <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(201,163,90,0.28);border-radius:7px;padding:7px;margin-bottom:8px;">
      <div style="font-size:11px;color:#fde68a;margin-bottom:4px;word-break:break-all;" data-ed-el="selTitle">Bấm vào vật thể trên bản đồ để chọn</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin-bottom:6px;">
        <label style="display:flex;flex-direction:column;font-size:10px;color:#cbd5e1;">X
          <input type="number" step="1" data-ed-in="x" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:3px 4px;font-size:11px;" />
        </label>
        <label style="display:flex;flex-direction:column;font-size:10px;color:#cbd5e1;">Y
          <input type="number" step="1" data-ed-in="y" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:3px 4px;font-size:11px;" />
        </label>
        <label style="display:flex;flex-direction:column;font-size:10px;color:#cbd5e1;">Scale
          <input type="number" step="0.05" min="0.25" max="3.0" data-ed-in="scale" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:3px 4px;font-size:11px;" />
        </label>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;">
        <button type="button" data-ed-act="flip" style="background:#2c2319;color:#fef3c7;border:1px solid #9a7b42;border-radius:5px;padding:4px 3px;cursor:pointer;font-size:10.5px;">Lật (F)</button>
        <button type="button" data-ed-act="hide" style="background:#4a1d1d;color:#fecaca;border:1px solid #ef4444;border-radius:5px;padding:4px 3px;cursor:pointer;font-size:10.5px;">Ẩn (Del)</button>
        <button type="button" data-ed-act="undo" style="background:#1e293b;color:#bfdbfe;border:1px solid #60a5fa;border-radius:5px;padding:4px 3px;cursor:pointer;font-size:10.5px;">Hoàn Tác</button>
      </div>
    </div>
    <label style="display:flex;align-items:center;gap:6px;margin-bottom:8px;cursor:pointer;font-size:11.5px;color:#e2e8f0;">
      <input type="checkbox" data-ed-in="geom" />
      <span>Khung Kiểm Duyệt Hình Học (G)</span>
    </label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:6px;">
      <button type="button" data-ed-act="saveLocal" style="background:#1e3a24;color:#bbf7d0;border:1px solid #4ade80;border-radius:6px;padding:5px 4px;cursor:pointer;font-size:11px;font-weight:700;">Lưu Nháp (Local)</button>
      <button type="button" data-ed-act="clearLocal" style="background:#3b2218;color:#fed7aa;border:1px solid #fb923c;border-radius:6px;padding:5px 4px;cursor:pointer;font-size:11px;font-weight:700;">Xóa Nháp Local</button>
    </div>
    <div style="display:grid;grid-template-columns:1.35fr 0.85fr;gap:5px;">
      <button type="button" data-ed-act="exportJs" style="background:#523a12;color:#fef08a;border:1px solid #facc15;border-radius:6px;padding:6px 4px;cursor:pointer;font-size:11px;font-weight:800;">Xuất file mapLayoutOverrides.js</button>
      <button type="button" data-ed-act="copyJson" style="background:#1e293b;color:#e0f2fe;border:1px solid #38bdf8;border-radius:6px;padding:6px 4px;cursor:pointer;font-size:11px;font-weight:700;">Copy JSON</button>
    </div>
    <div data-ed-el="status" style="margin-top:6px;font-size:10.5px;color:#86efac;min-height:14px;"></div>
  `;
  document.body.appendChild(panel);

  const elMapId = panel.querySelector('[data-ed-el="mapId"]');
  const elSelTitle = panel.querySelector('[data-ed-el="selTitle"]');
  const elStatus = panel.querySelector('[data-ed-el="status"]');
  const inX = panel.querySelector('[data-ed-in="x"]');
  const inY = panel.querySelector('[data-ed-in="y"]');
  const inScale = panel.querySelector('[data-ed-in="scale"]');
  const inGeom = panel.querySelector('[data-ed-in="geom"]');

  const setStatus = (msg, isWarn = false) => {
    elStatus.style.color = isWarn ? '#fca5a5' : '#86efac';
    elStatus.textContent = msg;
  };

  const syncPanelUI = () => {
    panel.hidden = !state.active;
    if (!state.active) return;
    elMapId.textContent = state.selectedMapId || resolveActiveMapId(G);
    inGeom.checked = Boolean(state.showGeometryOverlay);
    if (state.selected) {
      ensureItemBase(state.selected);
      const it = state.selected;
      elSelTitle.textContent = `[${it._editorType || 'PROP'}] ${it.id} (${it.sprite || it.name || it.nm || ''})${it.flipX ? ' · Lật' : ''}`;
      if (document.activeElement !== inX) inX.value = String(Math.round(it.x));
      if (document.activeElement !== inY) inY.value = String(Math.round(it.y));
      if (document.activeElement !== inScale) inScale.value = String(Number((it.scale ?? 1).toFixed(2)));
    } else {
      elSelTitle.textContent = 'Bấm chọn công trình / cổng / diorama / cây / NPC';
      if (document.activeElement !== inX) inX.value = '';
      if (document.activeElement !== inY) inY.value = '';
      if (document.activeElement !== inScale) inScale.value = '';
    }
  };

  const setActive = (next) => {
    state.active = Boolean(next);
    if (!state.active) {
      state.dragging = false;
      G._mapEditorDragging = false;
    }
    syncPanelUI();
  };

  const toggleGeometryOverlay = (next) => {
    state.showGeometryOverlay = next != null ? Boolean(next) : !state.showGeometryOverlay;
    syncPanelUI();
  };

  const mutateSelected = (fn, statusMsg) => {
    if (!state.selected) {
      setStatus('Chưa chọn vật thể nào!', true);
      return;
    }
    const before = snapshotItem(state.selected);
    fn(state.selected);
    recordUndo(state.selected, before);
    upsertOverrideForItem(state.selected);
    notifySpatial();
    syncPanelUI();
    if (statusMsg) setStatus(statusMsg);
  };

  const undoLast = () => {
    const entry = state.undoStack.pop();
    if (!entry) {
      setStatus('Không còn thao tác để hoàn tác.', true);
      return false;
    }
    restoreSnapshot(entry.item, entry.before);
    upsertOverrideForItem(entry.item);
    state.selected = entry.item.hidden ? null : entry.item;
    notifySpatial();
    syncPanelUI();
    setStatus(`Đã hoàn tác: ${entry.item.id}`);
    return true;
  };

  const exportModuleSource = () => generateOverridesModuleSource(state.overrides);
  const exportJsonString = () => JSON.stringify(state.overrides, null, 2);

  const downloadOverridesJs = () => {
    const src = exportModuleSource();
    try {
      const blob = new Blob([src], { type: 'application/javascript;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mapLayoutOverrides.js';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Đã tải xuống mapLayoutOverrides.js!');
    } catch {
      setStatus('Đã tạo nội dung mapLayoutOverrides.js.');
    }
    return src;
  };

  const resetLocalDrafts = () => {
    clearLocalDraftOverrides();
    state.overrides = getActiveMapLayoutOverrides();
    state.undoStack = [];
    // Re-apply committed repo overrides to all pools cleanly
    const pools = collectEditablePools(G);
    for (let i = 0; i < pools.length; i++) {
      const list = pools[i].items;
      const byMap = new Map();
      for (let j = 0; j < list.length; j++) {
        const it = list[j];
        if (!it) continue;
        const mId = pools[i].mapId || resolveItemMapId(G, it);
        if (!byMap.has(mId)) byMap.set(mId, []);
        byMap.get(mId).push(it);
      }
      for (const [mId, sub] of byMap.entries()) {
        applyLayoutOverridesToItems(mId, sub, 'PROP', state.overrides);
      }
    }
    state.selected = null;
    notifySpatial();
    syncPanelUI();
    setStatus('Đã xóa nháp local & khôi phục theo repo.');
  };

  // --- Input bindings on Panel ---
  const applyNumericInputs = () => {
    if (!state.selected) return;
    const nx = Number(inX.value);
    const ny = Number(inY.value);
    const nsc = Number(inScale.value);
    mutateSelected((it) => {
      if (Number.isFinite(nx)) it.x = Math.round(nx);
      if (Number.isFinite(ny)) it.y = Math.round(ny);
      if (Number.isFinite(nsc) && nsc > 0) applyItemScale(it, nsc);
    }, 'Đã cập nhật thông số vật thể.');
  };
  inX.addEventListener('change', applyNumericInputs);
  inY.addEventListener('change', applyNumericInputs);
  inScale.addEventListener('change', applyNumericInputs);
  inGeom.addEventListener('change', () => toggleGeometryOverlay(inGeom.checked));

  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ed-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-ed-act');
    if (act === 'close') setActive(false);
    else if (act === 'flip') mutateSelected((it) => { it.flipX = !it.flipX; }, 'Đã lật ngang.');
    else if (act === 'hide') {
      mutateSelected((it) => { it.hidden = true; }, 'Đã ẩn vật thể khỏi map.');
      state.selected = null;
      syncPanelUI();
    } else if (act === 'undo') undoLast();
    else if (act === 'saveLocal') {
      writeLocalDraftOverrides(state.overrides);
      setStatus('Đã lưu nháp vào localStorage (giữ nguyên khi F5).');
    } else if (act === 'clearLocal') resetLocalDrafts();
    else if (act === 'exportJs') downloadOverridesJs();
    else if (act === 'copyJson') {
      const txt = exportJsonString();
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(() => setStatus('Đã copy JSON vào clipboard!')).catch(() => setStatus('JSON đã sẵn sàng trong bộ nhớ.'));
      } else {
        setStatus('JSON đã sẵn sàng trong bộ nhớ.');
      }
    }
  });

  // --- Capture-phase Canvas Pointer & Wheel Events (only intercept when Editor active!) ---
  cv.addEventListener('pointerdown', (e) => {
    if (!state.active || e.button !== 0) return;
    const wpt = screenToWorld(e.clientX, e.clientY);
    const picked = pickItemAt(wpt.x, wpt.y);
    if (picked) {
      e.preventDefault();
      e.stopImmediatePropagation();
      clearClickToMoveTarget(G);
      ensureItemBase(picked);
      state.selected = picked;
      state.selectedMapId = resolveItemMapId(G, picked);
      state.dragging = true;
      G._mapEditorDragging = true;
      state.dragStartWorld = wpt;
      state.dragItemStart = { x: picked.x, y: picked.y };
      state.dragBeforeSnap = snapshotItem(picked);
      try { cv.setPointerCapture(e.pointerId); } catch {}
      syncPanelUI();
      setStatus(`Đang kéo ${picked.id}...`);
    } else {
      state.selected = null;
      syncPanelUI();
    }
  }, true);

  cv.addEventListener('pointermove', (e) => {
    if (!state.active || !state.dragging || !state.selected) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const wpt = screenToWorld(e.clientX, e.clientY);
    const dx = wpt.x - state.dragStartWorld.x;
    const dy = wpt.y - state.dragStartWorld.y;
    state.selected.x = Math.round(state.dragItemStart.x + dx);
    state.selected.y = Math.round(state.dragItemStart.y + dy);
    upsertOverrideForItem(state.selected);
    syncPanelUI();
  }, true);

  const finishDrag = (e) => {
    if (!state.dragging) return;
    if (e) {
      e.stopImmediatePropagation();
      try { cv.releasePointerCapture(e.pointerId); } catch {}
    }
    state.dragging = false;
    G._mapEditorDragging = false;
    if (state.selected && state.dragBeforeSnap) {
      const moved = state.selected.x !== state.dragBeforeSnap.x || state.selected.y !== state.dragBeforeSnap.y;
      if (moved) {
        recordUndo(state.selected, state.dragBeforeSnap);
        upsertOverrideForItem(state.selected);
        notifySpatial();
        setStatus(`Đã đặt ${state.selected.id} tại (${state.selected.x}, ${state.selected.y})`);
      }
    }
    state.dragBeforeSnap = null;
    syncPanelUI();
  };
  cv.addEventListener('pointerup', finishDrag, true);
  cv.addEventListener('pointercancel', finishDrag, true);

  cv.addEventListener('wheel', (e) => {
    if (!state.active || !state.selected) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) + delta), `Scale: ${((state.selected.scale ?? 1)).toFixed(2)}`);
  }, { capture: true, passive: false });

  // --- Keyboard Shortcuts (F9, G, [, ], F, Delete/Backspace, Ctrl+Z) ---
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F9') {
      e.preventDefault();
      e.stopImmediatePropagation();
      setActive(!state.active);
      return;
    }
    if (!state.active) return;
    const ae = document.activeElement;
    const typing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA');
    if (typing) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.stopImmediatePropagation();
      undoLast();
    } else if (e.key.toLowerCase() === 'g') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleGeometryOverlay();
    } else if (e.key === '[') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) - 0.05), 'Giảm scale -0.05');
    } else if (e.key === ']') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) + 0.05), 'Tăng scale +0.05');
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => { it.flipX = !it.flipX; }, 'Đã lật ngang (F).');
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => { it.hidden = true; }, 'Đã ẩn vật thể (Del).');
      state.selected = null;
      syncPanelUI();
    }
  }, true);

  // Auto-open if URL query has `?editor=1` on localhost
  try {
    const sp = new URLSearchParams(window.location.search || '');
    if (sp.get('editor') === '1') {
      setActive(true);
    }
  } catch {}

  _editorInstance = {
    state,
    setActive,
    toggleGeometryOverlay,
    selectById: (id) => {
      const pools = collectEditablePools(G);
      for (let i = 0; i < pools.length; i++) {
        const found = pools[i].items.find((it) => it && it.id === id);
        if (found) {
          ensureItemBase(found);
          state.selected = found;
          state.selectedMapId = resolveItemMapId(G, found);
          syncPanelUI();
          return found;
        }
      }
      return null;
    },
    exportModuleSource,
    exportJsonString,
    saveLocalDraft: () => writeLocalDraftOverrides(state.overrides),
    resetLocalDrafts,
    undoLast,
    syncPanelUI,
  };

  window.__DTDL_MAP_EDITOR__ = _editorInstance;
  return _editorInstance;
}

/**
 * Renders the Geometry Audit Overlay (Blue=Water, Yellow=Roads, Red=Buildings, Green=NPCs)
 * and the bright gold Selection Gizmo directly in world space when Editor is active on localhost.
 */
export function renderMapLayoutEditorOverlay(ctx, G, vLeft, vRight, vTop, vBottom, now) {
  if (!isLocalEditorHost() || !G?._mapEditor?.active) return;
  const ed = G._mapEditor;

  // 1. Geometry Audit Overlay (`G` key toggle)
  if (ed.showGeometryOverlay && !G.inHomestead && !G.inSect && !G.dungeon && !G.inCelestialRealm) {
    const geom = getGeometryAuditPrimitives(null);
    ctx.save();

    // BLUE: Water (Lakes + Rivers + +50px safety rim)
    ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.88)';
    ctx.lineWidth = 2.5;
    for (const w of geom.waters) {
      if (w.cx + w.rx + 90 < vLeft || w.cx - w.rx - 90 > vRight || w.cy + w.ry + 90 < vTop || w.cy - w.ry - 90 > vBottom) continue;
      ctx.beginPath();
      ctx.ellipse(w.cx, w.cy, w.rx + PLACEMENT_MARGINS.waterPadPx, w.ry + PLACEMENT_MARGINS.waterPadPx, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const riv of geom.rivers) {
      const pts = riv.pts || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = (riv.width || 68) + PLACEMENT_MARGINS.waterPadPx * 2;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.stroke();
    }

    // YELLOW: Roads & Avenues
    for (const rd of geom.roads) {
      if (rd.maxX + 120 < vLeft || rd.minX - 120 > vRight || rd.maxY + 120 < vTop || rd.minY - 120 > vBottom) continue;
      const pts = rd.points || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 2) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = (rd.width || 62) + PLACEMENT_MARGINS.roadExtraPadPx * 2;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.stroke();
    }

    // RED: Building collision boxes (+30px body, +70px south front door) & City Walls
    ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.92)';
    ctx.lineWidth = 2;
    for (const b of geom.buildings) {
      if (b.x + b.w + 80 < vLeft || b.x - 80 > vRight || b.y + b.h + 100 < vTop || b.y - 80 > vBottom) continue;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      // Front-door clearance apron (+70px)
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.fillRect(b.x - 16, b.y + b.h, b.w + 32, PLACEMENT_MARGINS.buildingFrontDoorPadPx);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
    }
    for (const cw of geom.cityWalls) {
      if (cw.x + cw.w < vLeft || cw.x > vRight || cw.y + cw.h < vTop || cw.y > vBottom) continue;
      ctx.fillRect(cw.x, cw.y, cw.w, cw.h);
      ctx.strokeRect(cw.x, cw.y, cw.w, cw.h);
    }

    // GREEN: NPC (95px), Spawn, Teleport & Arena Exclusion Circles
    ctx.fillStyle = 'rgba(34, 197, 94, 0.20)';
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.90)';
    ctx.lineWidth = 2;
    for (const n of geom.npcs) {
      if (n.x + 120 < vLeft || n.x - 120 > vRight || n.y + 120 < vTop || n.y - 120 > vBottom) continue;
      ctx.beginPath();
      ctx.arc(n.x, n.y, PLACEMENT_MARGINS.npcMinDistPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const c of geom.criticalCircles) {
      if (c.x + c.r < vLeft || c.x - c.r > vRight || c.y + c.r < vTop || c.y - c.r > vBottom) continue;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  // 2. Bright Gold Selection Bounding Box + Anchor Crosshair
  if (ed.selected && !ed.selected.hidden) {
    const b = getItemBounds(ed.selected);
    if (b) {
      const pulse = 0.78 + Math.sin(now * 6) * 0.22;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 213, 79, ${pulse.toFixed(2)})`;
      ctx.fillStyle = 'rgba(255, 213, 79, 0.10)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 6]);
      ctx.fillRect(b.left, b.top, b.w, b.h);
      ctx.strokeRect(b.left, b.top, b.w, b.h);
      ctx.setLineDash([]);

      // Anchor crosshair
      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.anchorX - 12, b.anchorY); ctx.lineTo(b.anchorX + 12, b.anchorY);
      ctx.moveTo(b.anchorX, b.anchorY - 12); ctx.lineTo(b.anchorX, b.anchorY + 12);
      ctx.stroke();

      // Floating ID & Coordinate tag
      const tag = `${ed.selected.id} (${Math.round(ed.selected.x)}, ${Math.round(ed.selected.y)}) ×${Number((ed.selected.scale ?? 1).toFixed(2))}`;
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const tw = Math.ceil(ctx.measureText(tag).width) + 16;
      ctx.fillStyle = 'rgba(18, 14, 10, 0.90)';
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(b.left + b.w * 0.5 - tw * 0.5, b.top - 26, tw, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffe082';
      ctx.fillText(tag, b.left + b.w * 0.5, b.top - 11);
      ctx.restore();
    }
  }
}

