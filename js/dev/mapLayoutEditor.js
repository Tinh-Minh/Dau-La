// ============================================================================
// LOCALHOST-ONLY FULL-POWER F9 MAP LAYOUT EDITOR (`js/dev/mapLayoutEditor.js`)
//
// STRICT SECURITY GATE:
//   - Only activates when `window.location.hostname` is `localhost` or `127.0.0.1`.
//   - 100% hidden & inert on Live Cloudflare Pages (`dau-tu-dai-luc.pages.dev`).
//
// Full Creative World Builder Capabilities:
//   - Toggle with `F9` or URL `?editor=1`
//   - Switch 2 Modes: `🧍 Chế độ Nhân Vật` <-> `🎨 Chế độ Sáng Tạo (Free Cam)`
//     (Creative Mode hides hero/companions, freezes mobs, right-drag / WASD pan, wheel/buttons zoom 0.35x-2.0x)
//   - 100% Editable Objects: BUILDINGS, GATES, DIORAMAS, PROPS, DECORATIONS, BRIDGES,
//     VEINS, ARENA, NPCS, SECT/HOMESTEAD SCENERY & Custom Asset Library items (`Tab` cycles overlaps!)
//   - Asset Library Palette (`editorAssetManifest.js` — 211 verified PNGs across 8 categories):
//     search, filter, thumbnail preview, click-to-place ghost, `ESC` cancel, `Ctrl+D` clone!
//   - 4-Direction Rotate (`0°/90°/180°/270°`, `Q`/`E`), Flip X (`F`) & Flip Y (`V`),
//     Scale (`[`/`]` / `-`/`+`), Render Layer (`ground` / `ysort`) + `footOffsetY`
//   - Per-Object Collision (`Passable` vs `Solid` + `colW`/`colH`/`colOffsetY` live red box)
//   - Geometry Audit Overlay (`G`), Save Local Draft, Undo (`Ctrl+Z`), Export full `mapLayoutOverrides.js`
// ============================================================================

import { BUILDINGS, NPCS, REGIONS, RIVER_BRIDGES } from '../config/worldData.js';
import { HIDDEN_NPCS } from '../config/hiddenQuests.js';
import { ARENA_STAGE } from '../systems/arena.js';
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
  normalizeRotationDeg,
  inferDefaultRenderLayer,
  getCustomItemsForMap,
  addCustomItemToMap,
  syncCustomItemsFromOverrides,
  getCustomSpriteImage,
  drawGroundedTransformedSprite,
} from '../data/mapLayoutOverrides.js';
import { getSectScenery, getHomesteadScenery } from '../render/privateMaps.js';
import { clearClickToMoveTarget } from '../systems/locomotion8Dir.js';
import { ECOSYSTEM_SPRITE_PATHS, ENVIRONMENT_SPRITE_PATHS } from '../core/assetLoader.js';
import { EDITOR_ASSET_CATEGORIES, EDITOR_ASSET_MANIFEST } from './editorAssetManifest.js';

let _editorInstance = null;

function resolveItemSpriteSrc(item) {
  if (!item) return '';
  if (item.src) return item.src;
  const sp = item.sprite;
  if (!sp) return '';
  const rel = ECOSYSTEM_SPRITE_PATHS[sp] || ENVIRONMENT_SPRITE_PATHS[sp] || sp;
  return rel.startsWith('assets/') ? rel : `assets/sprites/${rel}.png`;
}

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
      anchorY: item.y + (item.h || 90) + (Number(item.footOffsetY) || 0),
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
  if (type === 'ARENA') {
    const sc = Number.isFinite(item.scale) && item.scale > 0 ? item.scale : 1;
    const aw = Math.round(344 * sc);
    const ah = Math.round(344 * sc);
    return {
      left: item.x - aw * 0.5,
      top: item.y - ah * 0.5,
      w: aw,
      h: ah,
      anchorX: item.x,
      anchorY: item.y + ah * 0.5 + (Number(item.footOffsetY) || 0),
    };
  }
  if (type === 'VEIN') {
    const sc = Number.isFinite(item.scale) && item.scale > 0 ? item.scale : 1;
    const w = Math.round(162 * sc);
    const h = Math.round(162 * sc);
    return {
      left: item.x - w * 0.5,
      top: item.y + 42 - h,
      w,
      h,
      anchorX: item.x,
      anchorY: item.y + 42 + (Number(item.footOffsetY) || 0),
    };
  }
  if (type === 'BRIDGE') {
    const len = item.length || 140;
    const wid = item.width || 72;
    return {
      left: item.x - len * 0.5,
      top: item.y - wid * 0.5,
      w: len,
      h: wid,
      anchorX: item.x,
      anchorY: item.y,
    };
  }
  const w = item.w || item.drawW || 96;
  const h = item.h || item.drawH || 96;
  const baseY = item.drawH != null && item.w == null && !item.isCustom
    ? item.y + (item.kind === 'mountain' ? 24 : item.kind === 'giant_tree' ? 18 : 12)
    : item.y;
  return {
    left: item.x - w * 0.5,
    top: baseY - h,
    w,
    h,
    anchorX: item.x,
    anchorY: baseY + (Number(item.footOffsetY) || 0),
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
    return [
      { items: getCustomItemsForMap('private_homestead'), mapId: 'private_homestead' },
      { items: hs, mapId: 'private_homestead' },
    ];
  }
  if (G.inSect) {
    const sm = getSectScenery();
    applyLayoutOverridesToItems('private_sect', sm, 'PROP');
    return [
      { items: getCustomItemsForMap('private_sect'), mapId: 'private_sect' },
      { items: sm, mapId: 'private_sect' },
    ];
  }
  const bundle = getWorldParadiseScenery();
  const veins = REGIONS.map((r) => r.cityVein).filter(Boolean);
  const customPools = ['thien_thanh', 'region_0', 'region_1', 'region_2', 'region_3', 'region_4', 'region_5', 'region_6', 'region_7', 'region_8', 'region_9']
    .map((mId) => ({ items: getCustomItemsForMap(mId), mapId: mId }));
  return [
    ...customPools,
    { items: bundle.props || [] },
    { items: bundle.decals || [] },
    { items: BUILDINGS || [] },
    { items: [ARENA_STAGE], mapId: 'thien_thanh' },
    { items: veins },
    { items: RIVER_BRIDGES || [] },
    { items: NPCS || [] },
    { items: (HIDDEN_NPCS || []).filter((h) => h && !h.celestial) },
    { items: G.props || [] },
    { items: G.groundDetails || [] },
  ];
}

function ensureItemBase(item) {
  if (!item._baseLayout) {
    const baseW = item.w || item.drawW || 96;
    const baseH = item.h || item.drawH || 96;
    item._baseLayout = {
      x: item.x,
      y: item.y,
      w: item.w,
      h: item.h,
      drawW: item.drawW,
      drawH: item.drawH,
      scale: item.scale ?? 1,
      rotation: normalizeRotationDeg(item.rotation || 0),
      flipX: Boolean(item.flipX),
      flipY: Boolean(item.flipY),
      renderLayer: inferDefaultRenderLayer(item),
      footOffsetY: Number(item.footOffsetY) || 0,
      solid: item._editorType === 'BUILDING' ? true : (typeof item.solid === 'boolean' ? item.solid : ((item.r || 0) > 0 ? null : false)),
      colW: Math.max(16, Math.round(Number(item.colW) || baseW * 0.55)),
      colH: Math.max(16, Math.round(Number(item.colH) || Math.min(48, baseH * 0.30))),
      colOffsetY: Number(item.colOffsetY) || 0,
      hidden: Boolean(item.hidden),
    };
  }
  if (!item.id) {
    const sp = item.sprite || item.nm || item.name || 'obj';
    item.id = `${(item._editorType || 'prop').toLowerCase()}_${sp}_${Math.round(item.x)}_${Math.round(item.y)}`;
  }
  if (item.rotation == null) item.rotation = 0;
  if (!item.renderLayer) item.renderLayer = inferDefaultRenderLayer(item);
  if (item.footOffsetY == null) item.footOffsetY = 0;
  if (item.colW == null) item.colW = item._baseLayout.colW;
  if (item.colH == null) item.colH = item._baseLayout.colH;
  if (item.colOffsetY == null) item.colOffsetY = 0;
}

function applyItemScale(item, nextScale) {
  ensureItemBase(item);
  const clamped = Math.max(0.25, Math.min(3.5, Math.round(nextScale * 100) / 100));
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
    rotation: normalizeRotationDeg(item.rotation || 0),
    flipX: Boolean(item.flipX),
    flipY: Boolean(item.flipY),
    renderLayer: item.renderLayer || inferDefaultRenderLayer(item),
    footOffsetY: Math.round(Number(item.footOffsetY) || 0),
    solid: typeof item.solid === 'boolean' ? item.solid : item._baseLayout.solid,
    colW: Math.round(Number(item.colW) || 64),
    colH: Math.round(Number(item.colH) || 32),
    colOffsetY: Math.round(Number(item.colOffsetY) || 0),
    hidden: Boolean(item.hidden),
  };
}

function restoreSnapshot(item, snap) {
  if (!item || !snap) return;
  item.x = Math.round(snap.x);
  item.y = Math.round(snap.y);
  applyItemScale(item, snap.scale);
  item.rotation = normalizeRotationDeg(snap.rotation || 0);
  item.flipX = Boolean(snap.flipX);
  item.flipY = Boolean(snap.flipY);
  item.renderLayer = snap.renderLayer === 'ground' ? 'ground' : 'ysort';
  item.footOffsetY = Math.round(Number(snap.footOffsetY) || 0);
  item.solid = snap.solid;
  item.colW = Math.round(Number(snap.colW) || 64);
  item.colH = Math.round(Number(snap.colH) || 32);
  item.colOffsetY = Math.round(Number(snap.colOffsetY) || 0);
  item.hidden = Boolean(snap.hidden);
}

/**
 * Initialize localhost-only Full-Power F9 Map Layout Editor.
 * Returns `null` immediately on ANY non-localhost hostname (0 DOM, 0 listeners).
 */
export function initMapLayoutEditor(G, cv, getSize, { onSpatialMutated = null } = {}) {
  if (!isLocalEditorHost() || typeof document === 'undefined' || !cv) return null;
  if (_editorInstance) return _editorInstance;

  const state = {
    active: false,
    mode: 'play', // 'play' (Chế độ Nhân Vật) | 'creative' (Chế độ Sáng Tạo — Free Cam)
    showGeometryOverlay: false,
    selected: null,
    selectedMapId: null,
    lastHitStack: [],
    lastHitIdx: 0,
    dragging: false,
    panning: false,
    panStartClient: null,
    panStartCam: null,
    dragStartWorld: null,
    dragItemStart: null,
    dragBeforeSnap: null,
    placingAsset: null, // entry from EDITOR_ASSET_MANIFEST when dropping a new sprite
    cursorWorld: null,
    paletteOpen: false,
    paletteCategory: EDITOR_ASSET_CATEGORIES[0],
    paletteQuery: '',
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
      mapId,
      type: item._editorType || (item.isCustom ? 'CUSTOM' : 'PROP'),
      x: Math.round(item.x),
      y: Math.round(item.y),
      scale: Number((item.scale ?? 1).toFixed(2)),
      rotation: normalizeRotationDeg(item.rotation || 0),
      flipX: Boolean(item.flipX),
      flipY: Boolean(item.flipY),
      renderLayer: item.renderLayer === 'ground' ? 'ground' : 'ysort',
      footOffsetY: Math.round(Number(item.footOffsetY) || 0),
      hidden: Boolean(item.hidden),
    };
    if (item.isCustom) {
      rec.isCustom = true;
      rec.src = item.src || resolveItemSpriteSrc(item);
      rec.w = Math.round(item._baseLayout?.w || item.w || 128);
      rec.h = Math.round(item._baseLayout?.h || item.h || 128);
    }
    if (typeof item.solid === 'boolean') {
      rec.solid = item.solid;
      if (item.solid) {
        rec.colW = Math.max(12, Math.round(Number(item.colW) || 64));
        rec.colH = Math.max(12, Math.round(Number(item.colH) || 32));
        rec.colOffsetY = Math.round(Number(item.colOffsetY) || 0);
      }
    }
    const list = state.overrides[mapId];
    const idx = list.findIndex((r) => r.id === rec.id);
    if (idx >= 0) list[idx] = rec;
    else list.push(rec);
    state.selectedMapId = mapId;
  };

  const recordUndo = (item, beforeSnap) => {
    if (!item || !beforeSnap) return;
    state.undoStack.push({ item, before: beforeSnap });
    if (state.undoStack.length > 100) state.undoStack.shift();
  };

  const pickHitStackAt = (wx, wy) => {
    const pools = collectEditablePools(G);
    const hits = [];
    const seen = new Set();
    for (let pi = 0; pi < pools.length; pi++) {
      const items = pools[pi].items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it || it.hidden || seen.has(it)) continue;
        const b = getItemBounds(it);
        if (!b) continue;
        if (wx >= b.left - 8 && wx <= b.left + b.w + 8 && wy >= b.top - 8 && wy <= b.top + b.h + 8) {
          seen.add(it);
          const area = Math.max(1, b.w * b.h);
          hits.push({ item: it, sortY: b.anchorY, area, customBoost: it.isCustom ? 500 : 0 });
        }
      }
    }
    hits.sort((a, b) => (b.customBoost - a.customBoost) + (b.sortY - a.sortY) * 0.4 + (a.area - b.area) * 0.0005);
    return hits.map((h) => h.item);
  };

  const resolvePlacementMapId = (wx, wy) => {
    if (G.inHomestead) return 'private_homestead';
    if (G.inSect) return 'private_sect';
    const tt = REGIONS[0]?.cityRect;
    if (tt && wx >= tt.x && wx <= tt.x + tt.w && wy >= tt.y && wy <= tt.y + tt.h) return 'thien_thanh';
    const rid = Math.max(0, Math.min(9, Math.floor(wx / 24000) + Math.floor(wy / 24000) * 5));
    return `region_${rid}`;
  };

  const placeAssetAt = (assetDef, wx, wy, extra = {}) => {
    if (!assetDef) return null;
    const mapId = resolvePlacementMapId(wx, wy);
    const maxDim = 220;
    const nw = assetDef.w || 128;
    const nh = assetDef.h || 128;
    const fitScale = (nw > maxDim || nh > maxDim) ? (maxDim / Math.max(nw, nh)) : 1;
    const drawW = Math.max(32, Math.round(nw * fitScale));
    const drawH = Math.max(32, Math.round(nh * fitScale));
    const cid = `custom_${assetDef.id}_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
    const newItem = addCustomItemToMap(mapId, {
      id: cid,
      src: assetDef.src,
      sprite: assetDef.id,
      x: Math.round(wx),
      y: Math.round(wy),
      w: extra.w || drawW,
      h: extra.h || drawH,
      scale: extra.scale ?? 1,
      rotation: extra.rotation ?? 0,
      flipX: Boolean(extra.flipX),
      flipY: Boolean(extra.flipY),
      renderLayer: extra.renderLayer || assetDef.defaultLayer || 'ysort',
      footOffsetY: extra.footOffsetY ?? 0,
      solid: Boolean(extra.solid),
      colW: extra.colW || Math.round((extra.w || drawW) * 0.55),
      colH: extra.colH || Math.round(Math.min(48, (extra.h || drawH) * 0.28)),
      colOffsetY: extra.colOffsetY ?? 0,
      hidden: false,
    });
    getCustomSpriteImage(newItem.src);
    state.selected = newItem;
    state.selectedMapId = mapId;
    recordUndo(newItem, { ...snapshotItem(newItem), hidden: true });
    upsertOverrideForItem(newItem);
    notifySpatial();
    syncPanelUI();
    setStatus(`Đã đặt mới ${newItem.id} tại (${newItem.x}, ${newItem.y})`);
    return newItem;
  };

  const cloneSelectedItem = () => {
    if (!state.selected) {
      setStatus('Hãy chọn 1 vật thể trước khi nhân bản (Ctrl+D).', true);
      return null;
    }
    const it = state.selected;
    ensureItemBase(it);
    const src = resolveItemSpriteSrc(it);
    if (!src) {
      setStatus('Vật thể này chưa có ảnh PNG để nhân bản.', true);
      return null;
    }
    const baseW = it._baseLayout?.w || it._baseLayout?.drawW || it.w || it.drawW || 128;
    const baseH = it._baseLayout?.h || it._baseLayout?.drawH || it.h || it.drawH || 128;
    return placeAssetAt(
      { id: it.sprite || 'clone', src, w: baseW, h: baseH, defaultLayer: it.renderLayer || 'ysort' },
      it.x + 42,
      it.y,
      {
        w: baseW,
        h: baseH,
        scale: it.scale ?? 1,
        rotation: it.rotation || 0,
        flipX: Boolean(it.flipX),
        flipY: Boolean(it.flipY),
        renderLayer: it.renderLayer || 'ysort',
        footOffsetY: it.footOffsetY || 0,
        solid: it.solid === true,
        colW: it.colW,
        colH: it.colH,
        colOffsetY: it.colOffsetY || 0,
      }
    );
  };

  // --- Floating Full-Power World Builder Panel (top-right, localhost ONLY!) ---
  const panel = document.createElement('div');
  panel.id = 'dtdlMapLayoutEditorPanel';
  panel.hidden = true;
  panel.style.cssText = [
    'position:fixed', 'top:8px', 'right:8px', 'z-index:99999',
    'width:316px', 'max-height:calc(100vh - 16px)', 'overflow-y:auto',
    'background:rgba(16,14,12,0.95)', 'color:#f5ebd6',
    'border:1.5px solid #c9a35a', 'border-radius:10px', 'padding:9px 10px',
    'font:600 11.5px/1.35 system-ui,-apple-system,sans-serif',
    'box-shadow:0 12px 32px rgba(0,0,0,0.72)', 'user-select:none',
  ].join(';');

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;border-bottom:1px solid rgba(201,163,90,0.35);padding-bottom:5px;">
      <span style="color:#ffd54f;font-weight:800;font-size:12.5px;">🛠️ Map Layout Editor (F9)</span>
      <div style="display:flex;gap:4px;">
        <button type="button" data-ed-act="zoomOut" title="Thu nhỏ" style="background:#262018;color:#fde68a;border:1px solid #9a7b42;border-radius:4px;padding:1px 6px;cursor:pointer;font-weight:800;">−</button>
        <span data-ed-el="zoomTxt" style="font-size:10.5px;color:#cbd5e1;min-width:34px;text-align:center;line-height:20px;">1.0x</span>
        <button type="button" data-ed-act="zoomIn" title="Phóng to" style="background:#262018;color:#fde68a;border:1px solid #9a7b42;border-radius:4px;padding:1px 6px;cursor:pointer;font-weight:800;">+</button>
        <button type="button" data-ed-act="close" style="background:#3a2818;color:#ffe082;border:1px solid #c9a35a;border-radius:5px;padding:1px 7px;cursor:pointer;font-weight:700;">✕</button>
      </div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:6px;">
      <button type="button" data-ed-mode="play" style="padding:5px 4px;border-radius:6px;cursor:pointer;font-size:11px;font-weight:800;border:1px solid #c9a35a;">🧍 Chế độ Nhân Vật</button>
      <button type="button" data-ed-mode="creative" style="padding:5px 4px;border-radius:6px;cursor:pointer;font-size:11px;font-weight:800;border:1px solid #c9a35a;">🎨 Chế độ Sáng Tạo</button>
    </div>
    <div data-ed-el="modeHint" style="font-size:10px;color:#93c5fd;margin-bottom:6px;">
      Bản đồ: <strong data-ed-el="mapId">—</strong> · Tab: chuyển vật chồng nhau
    </div>

    <div style="background:rgba(255,255,255,0.05);border:1px solid rgba(201,163,90,0.28);border-radius:7px;padding:7px;margin-bottom:7px;">
      <div style="font-size:11px;color:#fde68a;margin-bottom:5px;word-break:break-all;" data-ed-el="selTitle">Bấm chọn bất kỳ vật thể nào trên map</div>

      <div style="display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:4px;margin-bottom:5px;">
        <label style="display:flex;flex-direction:column;font-size:10px;color:#cbd5e1;">X
          <input type="number" step="1" data-ed-in="x" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:2px 4px;font-size:11px;" />
        </label>
        <label style="display:flex;flex-direction:column;font-size:10px;color:#cbd5e1;">Y
          <input type="number" step="1" data-ed-in="y" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:2px 4px;font-size:11px;" />
        </label>
        <label style="display:flex;flex-direction:column;font-size:10px;color:#cbd5e1;">Scale
          <div style="display:flex;gap:2px;">
            <button type="button" data-ed-act="scaleDown" style="background:#2c2319;color:#fef3c7;border:1px solid #8a6d3b;border-radius:4px;padding:0 5px;cursor:pointer;">−</button>
            <input type="number" step="0.05" min="0.25" max="3.5" data-ed-in="scale" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:2px 3px;font-size:11px;" />
            <button type="button" data-ed-act="scaleUp" style="background:#2c2319;color:#fef3c7;border:1px solid #8a6d3b;border-radius:4px;padding:0 5px;cursor:pointer;">+</button>
          </div>
        </label>
      </div>

      <div style="font-size:10px;color:#cbd5e1;margin-bottom:3px;">Xoay 4 chiều (Q / E):</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-bottom:5px;">
        <button type="button" data-ed-rot="0" style="padding:3px 2px;border-radius:4px;cursor:pointer;font-size:10px;border:1px solid #8a6d3b;">0° Xuôi</button>
        <button type="button" data-ed-rot="90" style="padding:3px 2px;border-radius:4px;cursor:pointer;font-size:10px;border:1px solid #8a6d3b;">90° Phải</button>
        <button type="button" data-ed-rot="180" style="padding:3px 2px;border-radius:4px;cursor:pointer;font-size:10px;border:1px solid #8a6d3b;">180° Ngược</button>
        <button type="button" data-ed-rot="270" style="padding:3px 2px;border-radius:4px;cursor:pointer;font-size:10px;border:1px solid #8a6d3b;">270° Trái</button>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin-bottom:5px;">
        <button type="button" data-ed-act="flipX" style="background:#2c2319;color:#fef3c7;border:1px solid #9a7b42;border-radius:5px;padding:3px 2px;cursor:pointer;font-size:10px;">Lật Ngang (F)</button>
        <button type="button" data-ed-act="flipY" style="background:#2c2319;color:#fef3c7;border:1px solid #9a7b42;border-radius:5px;padding:3px 2px;cursor:pointer;font-size:10px;">Lật Dọc (V)</button>
        <button type="button" data-ed-act="clone" style="background:#1e3a4c;color:#bae6fd;border:1px solid #38bdf8;border-radius:5px;padding:3px 2px;cursor:pointer;font-size:10px;">Nhân bản (D)</button>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr 0.8fr;gap:4px;margin-bottom:6px;align-items:end;">
        <button type="button" data-ed-layer="ground" style="padding:3px 2px;border-radius:4px;cursor:pointer;font-size:10px;border:1px solid #8a6d3b;">Dưới chân (ground)</button>
        <button type="button" data-ed-layer="ysort" style="padding:3px 2px;border-radius:4px;cursor:pointer;font-size:10px;border:1px solid #8a6d3b;">Theo chân (ysort)</button>
        <label style="display:flex;flex-direction:column;font-size:9.5px;color:#cbd5e1;">footY±
          <input type="number" step="2" data-ed-in="footOffsetY" style="width:100%;box-sizing:border-box;background:#1e1a15;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:2px 3px;font-size:10.5px;" />
        </label>
      </div>

      <div style="border-top:1px solid rgba(255,255,255,0.1);padding-top:5px;margin-bottom:5px;">
        <div style="font-size:10px;color:#cbd5e1;margin-bottom:3px;">Va chạm (Collision):</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:4px;">
          <button type="button" data-ed-solid="false" style="padding:4px 2px;border-radius:5px;cursor:pointer;font-size:10px;font-weight:700;border:1px solid #4ade80;">✅ Đi xuyên qua</button>
          <button type="button" data-ed-solid="true" style="padding:4px 2px;border-radius:5px;cursor:pointer;font-size:10px;font-weight:700;border:1px solid #ef4444;">🚫 Cản lại (Solid)</button>
        </div>
        <div data-ed-el="colBoxRow" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;">
          <label style="display:flex;flex-direction:column;font-size:9.5px;color:#fca5a5;">Rộng (colW)
            <input type="number" step="4" min="12" max="600" data-ed-in="colW" style="width:100%;box-sizing:border-box;background:#261414;color:#fff;border:1px solid #dc2626;border-radius:4px;padding:2px 3px;font-size:10.5px;" />
          </label>
          <label style="display:flex;flex-direction:column;font-size:9.5px;color:#fca5a5;">Cao (colH)
            <input type="number" step="4" min="12" max="400" data-ed-in="colH" style="width:100%;box-sizing:border-box;background:#261414;color:#fff;border:1px solid #dc2626;border-radius:4px;padding:2px 3px;font-size:10.5px;" />
          </label>
          <label style="display:flex;flex-direction:column;font-size:9.5px;color:#fca5a5;">Đáy± (offY)
            <input type="number" step="4" data-ed-in="colOffsetY" style="width:100%;box-sizing:border-box;background:#261414;color:#fff;border:1px solid #dc2626;border-radius:4px;padding:2px 3px;font-size:10.5px;" />
          </label>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
        <button type="button" data-ed-act="hide" style="background:#4a1d1d;color:#fecaca;border:1px solid #ef4444;border-radius:5px;padding:4px 3px;cursor:pointer;font-size:10.5px;">Ẩn / Xóa (Del)</button>
        <button type="button" data-ed-act="undo" style="background:#1e293b;color:#bfdbfe;border:1px solid #60a5fa;border-radius:5px;padding:4px 3px;cursor:pointer;font-size:10.5px;">Hoàn Tác (Ctrl+Z)</button>
      </div>
    </div>

    <div style="background:rgba(255,255,255,0.04);border:1px solid rgba(201,163,90,0.3);border-radius:7px;padding:6px;margin-bottom:7px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
        <button type="button" data-ed-act="togglePalette" style="flex:1;text-align:left;background:#2e2418;color:#fde68a;border:1px solid #c9a35a;border-radius:5px;padding:4px 7px;cursor:pointer;font-size:11px;font-weight:800;">🖼️ Kho Ảnh Trang Trí (${EDITOR_ASSET_MANIFEST.length}) ▾</button>
        <button type="button" data-ed-act="cancelPlace" hidden style="background:#7f1d1d;color:#fecaca;border:1px solid #ef4444;border-radius:5px;padding:4px 6px;cursor:pointer;font-size:10px;font-weight:700;">Hủy (ESC)</button>
      </div>
      <div data-ed-el="paletteBody" hidden style="margin-top:6px;">
        <input type="text" placeholder="Tìm ảnh theo tên..." data-ed-in="paletteSearch" style="width:100%;box-sizing:border-box;background:#1a1612;color:#fff;border:1px solid #8a6d3b;border-radius:4px;padding:4px 6px;font-size:11px;margin-bottom:5px;" />
        <div data-ed-el="paletteTabs" style="display:flex;flex-wrap:wrap;gap:3px;margin-bottom:5px;"></div>
        <div data-ed-el="paletteGrid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;max-height:190px;overflow-y:auto;padding-right:2px;"></div>
      </div>
    </div>

    <label style="display:flex;align-items:center;gap:6px;margin-bottom:7px;cursor:pointer;font-size:11px;color:#e2e8f0;">
      <input type="checkbox" data-ed-in="geom" />
      <span>Khung Kiểm Duyệt Hình Học (G)</span>
    </label>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:5px;margin-bottom:5px;">
      <button type="button" data-ed-act="saveLocal" style="background:#1e3a24;color:#bbf7d0;border:1px solid #4ade80;border-radius:6px;padding:5px 4px;cursor:pointer;font-size:11px;font-weight:700;">Lưu Nháp (Local)</button>
      <button type="button" data-ed-act="clearLocal" style="background:#3b2218;color:#fed7aa;border:1px solid #fb923c;border-radius:6px;padding:5px 4px;cursor:pointer;font-size:11px;font-weight:700;">Xóa Nháp Local</button>
    </div>
    <div style="display:grid;grid-template-columns:1.35fr 0.85fr;gap:5px;">
      <button type="button" data-ed-act="exportJs" style="background:#523a12;color:#fef08a;border:1px solid #facc15;border-radius:6px;padding:6px 4px;cursor:pointer;font-size:11px;font-weight:800;">Xuất file mapLayoutOverrides.js</button>
      <button type="button" data-ed-act="copyJson" style="background:#1e293b;color:#e0f2fe;border:1px solid #38bdf8;border-radius:6px;padding:6px 4px;cursor:pointer;font-size:11px;font-weight:700;">Copy JSON</button>
    </div>
    <div data-ed-el="status" style="margin-top:5px;font-size:10.5px;color:#86efac;min-height:14px;"></div>
  `;
  document.body.appendChild(panel);

  const elMapId = panel.querySelector('[data-ed-el="mapId"]');
  const elZoomTxt = panel.querySelector('[data-ed-el="zoomTxt"]');
  const elSelTitle = panel.querySelector('[data-ed-el="selTitle"]');
  const elStatus = panel.querySelector('[data-ed-el="status"]');
  const elColBoxRow = panel.querySelector('[data-ed-el="colBoxRow"]');
  const elPaletteBody = panel.querySelector('[data-ed-el="paletteBody"]');
  const elPaletteTabs = panel.querySelector('[data-ed-el="paletteTabs"]');
  const elPaletteGrid = panel.querySelector('[data-ed-el="paletteGrid"]');
  const btnCancelPlace = panel.querySelector('[data-ed-act="cancelPlace"]');
  const inX = panel.querySelector('[data-ed-in="x"]');
  const inY = panel.querySelector('[data-ed-in="y"]');
  const inScale = panel.querySelector('[data-ed-in="scale"]');
  const inFootY = panel.querySelector('[data-ed-in="footOffsetY"]');
  const inColW = panel.querySelector('[data-ed-in="colW"]');
  const inColH = panel.querySelector('[data-ed-in="colH"]');
  const inColOffY = panel.querySelector('[data-ed-in="colOffsetY"]');
  const inGeom = panel.querySelector('[data-ed-in="geom"]');
  const inSearch = panel.querySelector('[data-ed-in="paletteSearch"]');

  const setStatus = (msg, isWarn = false) => {
    elStatus.style.color = isWarn ? '#fca5a5' : '#86efac';
    elStatus.textContent = msg;
  };

  const renderPalette = () => {
    if (!state.paletteOpen) return;
    elPaletteTabs.innerHTML = EDITOR_ASSET_CATEGORIES.map((cat) => {
      const act = cat === state.paletteCategory;
      return `<button type="button" data-ed-cat="${cat}" style="padding:2px 6px;border-radius:4px;cursor:pointer;font-size:10px;font-weight:700;background:${act ? '#854d0e' : '#1f1b16'};color:${act ? '#fef08a' : '#cbd5e1'};border:1px solid ${act ? '#facc15' : '#574a38'};">${cat}</button>`;
    }).join('');
    const q = state.paletteQuery.trim().toLowerCase();
    const list = EDITOR_ASSET_MANIFEST.filter((it) => {
      if (q) return it.id.toLowerCase().includes(q) || it.label.toLowerCase().includes(q) || it.category.toLowerCase().includes(q);
      return it.category === state.paletteCategory;
    });
    elPaletteGrid.innerHTML = list.map((it) => {
      const isPick = state.placingAsset && state.placingAsset.src === it.src;
      return `<button type="button" data-ed-asset="${it.src}" title="${it.id} (${it.w}×${it.h})" style="display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 2px;border-radius:5px;cursor:pointer;background:${isPick ? '#422006' : '#1c1915'};border:1.5px solid ${isPick ? '#facc15' : '#4a3f30'};color:#e2e8f0;font-size:9px;overflow:hidden;">
        <img src="${it.src}" loading="lazy" style="width:52px;height:44px;object-fit:contain;pointer-events:none;" />
        <span style="max-width:82px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${it.id}</span>
      </button>`;
    }).join('');
  };

  const syncPanelUI = () => {
    panel.hidden = !state.active;
    if (!state.active) return;
    elMapId.textContent = state.selectedMapId || resolveActiveMapId(G);
    elZoomTxt.textContent = `${Number((G.cam?.targetZoom || G.cam?.zoom || 1).toFixed(2))}x`;
    inGeom.checked = Boolean(state.showGeometryOverlay);
    elPaletteBody.hidden = !state.paletteOpen;
    btnCancelPlace.hidden = !state.placingAsset;

    panel.querySelectorAll('[data-ed-mode]').forEach((b) => {
      const activeMode = b.getAttribute('data-ed-mode') === state.mode;
      b.style.background = activeMode ? '#854d0e' : '#241e18';
      b.style.color = activeMode ? '#fef08a' : '#cbd5e1';
      b.style.borderColor = activeMode ? '#facc15' : '#6e5a3b';
    });

    if (state.selected) {
      ensureItemBase(state.selected);
      const it = state.selected;
      const rot = normalizeRotationDeg(it.rotation || 0);
      const layer = it.renderLayer === 'ground' ? 'ground' : 'ysort';
      const isSolid = it.solid === true;
      elSelTitle.textContent = `[${it._editorType || 'PROP'}] ${it.id}${it.flipX ? ' · LậtX' : ''}${it.flipY ? ' · LậtY' : ''} · ${rot}°`;
      if (document.activeElement !== inX) inX.value = String(Math.round(it.x));
      if (document.activeElement !== inY) inY.value = String(Math.round(it.y));
      if (document.activeElement !== inScale) inScale.value = String(Number((it.scale ?? 1).toFixed(2)));
      if (document.activeElement !== inFootY) inFootY.value = String(Math.round(Number(it.footOffsetY) || 0));
      if (document.activeElement !== inColW) inColW.value = String(Math.round(Number(it.colW) || 64));
      if (document.activeElement !== inColH) inColH.value = String(Math.round(Number(it.colH) || 32));
      if (document.activeElement !== inColOffY) inColOffY.value = String(Math.round(Number(it.colOffsetY) || 0));
      elColBoxRow.style.display = isSolid ? 'grid' : 'none';

      panel.querySelectorAll('[data-ed-rot]').forEach((b) => {
        const match = Number(b.getAttribute('data-ed-rot')) === rot;
        b.style.background = match ? '#854d0e' : '#221d17';
        b.style.color = match ? '#fef08a' : '#e2e8f0';
      });
      panel.querySelectorAll('[data-ed-layer]').forEach((b) => {
        const match = b.getAttribute('data-ed-layer') === layer;
        b.style.background = match ? '#1d4ed8' : '#221d17';
        b.style.color = match ? '#eff6ff' : '#cbd5e1';
      });
      panel.querySelectorAll('[data-ed-solid]').forEach((b) => {
        const want = b.getAttribute('data-ed-solid') === 'true';
        const match = want === isSolid;
        b.style.background = match ? (want ? '#7f1d1d' : '#14532d') : '#1f1a15';
        b.style.color = match ? '#fff' : '#94a3b8';
      });
    } else {
      elSelTitle.textContent = state.placingAsset
        ? `Đang đặt mới: ${state.placingAsset.id} (Click map để đặt, ESC hủy)`
        : 'Bấm chọn công trình / cổng / diorama / cây / NPC';
      elColBoxRow.style.display = 'none';
      if (document.activeElement !== inX) inX.value = '';
      if (document.activeElement !== inY) inY.value = '';
      if (document.activeElement !== inScale) inScale.value = '';
      if (document.activeElement !== inFootY) inFootY.value = '';
    }
    renderPalette();
  };

  const setActive = (next) => {
    state.active = Boolean(next);
    if (!state.active) {
      state.dragging = false;
      state.panning = false;
      state.placingAsset = null;
      G._mapEditorDragging = false;
    }
    syncPanelUI();
  };

  const setMode = (mode) => {
    state.mode = mode === 'creative' ? 'creative' : 'play';
    if (state.mode === 'creative') {
      clearClickToMoveTarget(G);
      setStatus('Chế độ Sáng Tạo: giữ chuột phải hoặc WASD để bay camera tự do!');
    } else {
      setStatus('Chế độ Nhân Vật: đi bộ kiểm tra va chạm & Y-Sort.');
    }
    syncPanelUI();
  };

  const setZoom = (nextZ) => {
    const clamped = Math.max(0.35, Math.min(2.0, Math.round(nextZ * 100) / 100));
    G.cam.targetZoom = clamped;
    if (state.mode === 'creative') G.cam.zoom = clamped;
    syncPanelUI();
  };

  const toggleGeometryOverlay = (next) => {
    state.showGeometryOverlay = next != null ? Boolean(next) : !state.showGeometryOverlay;
    syncPanelUI();
  };

  const mutateSelected = (fn, statusMsg) => {
    if (!state.selected) {
      setStatus('Chưa chọn vật thể nào!', true);
      return false;
    }
    const before = snapshotItem(state.selected);
    fn(state.selected);
    recordUndo(state.selected, before);
    upsertOverrideForItem(state.selected);
    notifySpatial();
    syncPanelUI();
    if (statusMsg) setStatus(statusMsg);
    return true;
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
    syncCustomItemsFromOverrides(state.overrides);
    state.undoStack = [];
    const pools = collectEditablePools(G);
    for (let i = 0; i < pools.length; i++) {
      const list = pools[i].items;
      const byMap = new Map();
      for (let j = 0; j < list.length; j++) {
        const it = list[j];
        if (!it || it.isCustom) continue;
        const mId = pools[i].mapId || resolveItemMapId(G, it);
        if (!byMap.has(mId)) byMap.set(mId, []);
        byMap.get(mId).push(it);
      }
      for (const [mId, sub] of byMap.entries()) {
        applyLayoutOverridesToItems(mId, sub, 'PROP', state.overrides);
      }
    }
    state.selected = null;
    state.placingAsset = null;
    notifySpatial();
    syncPanelUI();
    setStatus('Đã xóa nháp local & khôi phục theo repo.');
  };

  // --- Panel Event Bindings ---
  const applyNumericInputs = () => {
    if (!state.selected) return;
    const nx = Number(inX.value);
    const ny = Number(inY.value);
    const nsc = Number(inScale.value);
    const nfy = Number(inFootY.value);
    const ncw = Number(inColW.value);
    const nch = Number(inColH.value);
    const ncoy = Number(inColOffY.value);
    mutateSelected((it) => {
      if (Number.isFinite(nx)) it.x = Math.round(nx);
      if (Number.isFinite(ny)) it.y = Math.round(ny);
      if (Number.isFinite(nsc) && nsc > 0) applyItemScale(it, nsc);
      if (Number.isFinite(nfy)) it.footOffsetY = Math.round(nfy);
      if (Number.isFinite(ncw) && ncw >= 12) it.colW = Math.round(ncw);
      if (Number.isFinite(nch) && nch >= 12) it.colH = Math.round(nch);
      if (Number.isFinite(ncoy)) it.colOffsetY = Math.round(ncoy);
    }, 'Đã cập nhật thông số vật thể.');
  };
  [inX, inY, inScale, inFootY, inColW, inColH, inColOffY].forEach((el) => el.addEventListener('change', applyNumericInputs));
  inGeom.addEventListener('change', () => toggleGeometryOverlay(inGeom.checked));
  inSearch.addEventListener('input', () => {
    state.paletteQuery = inSearch.value;
    renderPalette();
  });

  panel.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-ed-mode]');
    if (modeBtn) { setMode(modeBtn.getAttribute('data-ed-mode')); return; }

    const rotBtn = e.target.closest('[data-ed-rot]');
    if (rotBtn) {
      const deg = Number(rotBtn.getAttribute('data-ed-rot'));
      mutateSelected((it) => { it.rotation = normalizeRotationDeg(deg); }, `Xoay ${deg}°`);
      return;
    }

    const layerBtn = e.target.closest('[data-ed-layer]');
    if (layerBtn) {
      const ly = layerBtn.getAttribute('data-ed-layer');
      mutateSelected((it) => { it.renderLayer = ly; }, `Đổi lớp hiển thị: ${ly}`);
      return;
    }

    const solidBtn = e.target.closest('[data-ed-solid]');
    if (solidBtn) {
      const isSolid = solidBtn.getAttribute('data-ed-solid') === 'true';
      mutateSelected((it) => { it.solid = isSolid; }, isSolid ? 'Va chạm: 🚫 Cản lại (Solid)' : 'Va chạm: ✅ Đi xuyên qua (Passable)');
      return;
    }

    const catBtn = e.target.closest('[data-ed-cat]');
    if (catBtn) {
      state.paletteCategory = catBtn.getAttribute('data-ed-cat');
      state.paletteQuery = '';
      inSearch.value = '';
      renderPalette();
      return;
    }

    const assetBtn = e.target.closest('[data-ed-asset]');
    if (assetBtn) {
      const src = assetBtn.getAttribute('data-ed-asset');
      const found = EDITOR_ASSET_MANIFEST.find((a) => a.src === src);
      if (found) {
        state.placingAsset = found;
        state.selected = null;
        getCustomSpriteImage(found.src);
        syncPanelUI();
        setStatus(`Chọn ảnh ${found.id}: bấm chuột trái lên bản đồ để đặt!`);
      }
      return;
    }

    const btn = e.target.closest('[data-ed-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-ed-act');
    if (act === 'close') setActive(false);
    else if (act === 'zoomIn') setZoom((G.cam.targetZoom || G.cam.zoom || 1) + 0.15);
    else if (act === 'zoomOut') setZoom((G.cam.targetZoom || G.cam.zoom || 1) - 0.15);
    else if (act === 'scaleUp') mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) + 0.05), 'Tăng scale +0.05');
    else if (act === 'scaleDown') mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) - 0.05), 'Giảm scale -0.05');
    else if (act === 'flipX') mutateSelected((it) => { it.flipX = !it.flipX; }, 'Đã lật ngang (flipX).');
    else if (act === 'flipY') mutateSelected((it) => { it.flipY = !it.flipY; }, 'Đã lật dọc (flipY).');
    else if (act === 'clone') cloneSelectedItem();
    else if (act === 'hide') {
      mutateSelected((it) => { it.hidden = true; }, 'Đã ẩn vật thể khỏi map.');
      state.selected = null;
      syncPanelUI();
    } else if (act === 'undo') undoLast();
    else if (act === 'togglePalette') {
      state.paletteOpen = !state.paletteOpen;
      syncPanelUI();
    } else if (act === 'cancelPlace') {
      state.placingAsset = null;
      syncPanelUI();
      setStatus('Đã thoát chế độ đặt ảnh mới.');
    } else if (act === 'saveLocal') {
      writeLocalDraftOverrides(state.overrides);
      setStatus('Đã lưu nháp vào localStorage (giữ nguyên khi F5).');
    } else if (act === 'clearLocal') resetLocalDrafts();
    else if (act === 'exportJs') downloadOverridesJs();
    else if (act === 'copyJson') {
      const txt = exportJsonString();
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(() => setStatus('Đã copy JSON vào clipboard!')).catch(() => setStatus('JSON đã sẵn sàng.'));
      } else {
        setStatus('JSON đã sẵn sàng.');
      }
    }
  });

  // --- Capture-phase Canvas Pointer, Right-Click Pan & Wheel Events ---
  cv.addEventListener('contextmenu', (e) => {
    if (state.active && state.mode === 'creative') e.preventDefault();
  }, true);

  cv.addEventListener('pointerdown', (e) => {
    if (!state.active) return;
    // Right-click drag to pan camera freely in Creative Mode!
    if (e.button === 2 && state.mode === 'creative') {
      e.preventDefault();
      e.stopImmediatePropagation();
      state.panning = true;
      state.panStartClient = { x: e.clientX, y: e.clientY };
      state.panStartCam = { cx: G.cam.cx || 460, cy: G.cam.cy || 460 };
      try { cv.setPointerCapture(e.pointerId); } catch {}
      return;
    }
    if (e.button !== 0) return;
    const wpt = screenToWorld(e.clientX, e.clientY);
    state.cursorWorld = wpt;

    // Placement Mode: drop new custom item onto ground!
    if (state.placingAsset) {
      e.preventDefault();
      e.stopImmediatePropagation();
      placeAssetAt(state.placingAsset, wpt.x, wpt.y);
      return;
    }

    const stack = pickHitStackAt(wpt.x, wpt.y);
    if (stack.length) {
      e.preventDefault();
      e.stopImmediatePropagation();
      clearClickToMoveTarget(G);
      const picked = stack[0];
      state.lastHitStack = stack;
      state.lastHitIdx = 0;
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
      setStatus(`Đang kéo ${picked.id}${stack.length > 1 ? ` (1/${stack.length} · Tab đổi)` : ''}...`);
    } else {
      if (state.mode === 'creative') {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      state.selected = null;
      state.lastHitStack = [];
      syncPanelUI();
    }
  }, true);

  cv.addEventListener('pointermove', (e) => {
    if (!state.active) return;
    const wpt = screenToWorld(e.clientX, e.clientY);
    state.cursorWorld = wpt;

    if (state.panning && state.mode === 'creative') {
      e.preventDefault();
      e.stopImmediatePropagation();
      const zoom = Math.max(0.35, G.cam.zoom || 1);
      G.cam.cx = Math.round(state.panStartCam.cx - (e.clientX - state.panStartClient.x) / zoom);
      G.cam.cy = Math.round(state.panStartCam.cy - (e.clientY - state.panStartClient.y) / zoom);
      return;
    }
    if (!state.dragging || !state.selected) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const dx = wpt.x - state.dragStartWorld.x;
    const dy = wpt.y - state.dragStartWorld.y;
    state.selected.x = Math.round(state.dragItemStart.x + dx);
    state.selected.y = Math.round(state.dragItemStart.y + dy);
    upsertOverrideForItem(state.selected);
    syncPanelUI();
  }, true);

  const finishPointer = (e) => {
    if (state.panning) {
      state.panning = false;
      if (e) { e.stopImmediatePropagation(); try { cv.releasePointerCapture(e.pointerId); } catch {} }
      return;
    }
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
  cv.addEventListener('pointerup', finishPointer, true);
  cv.addEventListener('pointercancel', finishPointer, true);

  cv.addEventListener('wheel', (e) => {
    if (!state.active) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (state.mode === 'creative' && !state.selected) {
      const dz = e.deltaY < 0 ? 0.10 : -0.10;
      setZoom((G.cam.targetZoom || G.cam.zoom || 1) + dz);
      return;
    }
    if (state.selected) {
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) + delta), `Scale: ${((state.selected.scale ?? 1)).toFixed(2)}`);
    } else {
      const dz = e.deltaY < 0 ? 0.10 : -0.10;
      setZoom((G.cam.targetZoom || G.cam.zoom || 1) + dz);
    }
  }, { capture: true, passive: false });

  // --- Keyboard Shortcuts (F9, Tab, ESC, G, Q/E, F, V, [/], Ctrl+Z, Ctrl+D, Delete) ---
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
    if (typing && e.key !== 'Escape') return;

    const lk = e.key.toLowerCase();
    if (e.key === 'Escape') {
      if (state.placingAsset) {
        e.preventDefault();
        e.stopImmediatePropagation();
        state.placingAsset = null;
        syncPanelUI();
        setStatus('Đã thoát chế độ đặt ảnh mới.');
      }
    } else if (e.key === 'Tab') {
      if (state.lastHitStack.length > 1) {
        e.preventDefault();
        e.stopImmediatePropagation();
        state.lastHitIdx = (state.lastHitIdx + 1) % state.lastHitStack.length;
        state.selected = state.lastHitStack[state.lastHitIdx];
        ensureItemBase(state.selected);
        state.selectedMapId = resolveItemMapId(G, state.selected);
        syncPanelUI();
        setStatus(`Chọn (${state.lastHitIdx + 1}/${state.lastHitStack.length}): ${state.selected.id}`);
      }
    } else if ((e.ctrlKey || e.metaKey) && lk === 'z') {
      e.preventDefault();
      e.stopImmediatePropagation();
      undoLast();
    } else if ((e.ctrlKey || e.metaKey) && lk === 'd') {
      e.preventDefault();
      e.stopImmediatePropagation();
      cloneSelectedItem();
    } else if (lk === 'g') {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleGeometryOverlay();
    } else if (lk === 'q') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => { it.rotation = normalizeRotationDeg((it.rotation || 0) - 90); }, 'Xoay trái -90°');
    } else if (lk === 'e') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => { it.rotation = normalizeRotationDeg((it.rotation || 0) + 90); }, 'Xoay phải +90°');
    } else if (e.key === '[') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) - 0.05), 'Giảm scale -0.05');
    } else if (e.key === ']') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => applyItemScale(it, (it.scale ?? 1) + 0.05), 'Tăng scale +0.05');
    } else if (lk === 'f') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => { it.flipX = !it.flipX; }, 'Đã lật ngang (F).');
    } else if (lk === 'v') {
      e.preventDefault();
      e.stopImmediatePropagation();
      mutateSelected((it) => { it.flipY = !it.flipY; }, 'Đã lật dọc (V).');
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
    if (sp.get('editor') === '1') setActive(true);
  } catch {}

  _editorInstance = {
    state,
    setActive,
    setMode,
    setZoom,
    toggleGeometryOverlay,
    openPalette: (open = true) => { state.paletteOpen = Boolean(open); syncPanelUI(); },
    startPlacingAsset: (assetIdOrSrc) => {
      const found = EDITOR_ASSET_MANIFEST.find((a) => a.id === assetIdOrSrc || a.src === assetIdOrSrc);
      if (found) {
        state.placingAsset = found;
        state.selected = null;
        getCustomSpriteImage(found.src);
        syncPanelUI();
      }
      return found || null;
    },
    placeAssetAt,
    cloneSelectedItem,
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
    mutateSelected,
    exportModuleSource,
    exportJsonString,
    saveLocalDraft: () => writeLocalDraftOverrides(state.overrides),
    resetLocalDrafts,
    undoLast,
    syncPanelUI,
    manifestCount: EDITOR_ASSET_MANIFEST.length,
  };

  window.__DTDL_MAP_EDITOR__ = _editorInstance;
  return _editorInstance;
}

/**
 * Renders:
 * 1) Geometry Audit Overlay (`G`)
 * 2) Live Placement Ghost Preview when placing an asset from the Library
 * 3) Bright Gold Selection Box + Red Solid Collision Box (when Solid is enabled!)
 */
export function renderMapLayoutEditorOverlay(ctx, G, vLeft, vRight, vTop, vBottom, now) {
  if (!isLocalEditorHost() || !G?._mapEditor?.active) return;
  const ed = G._mapEditor;

  // 1. Geometry Audit Overlay (`G` key toggle)
  if (ed.showGeometryOverlay && !G.inHomestead && !G.inSect && !G.dungeon && !G.inCelestialRealm) {
    const geom = getGeometryAuditPrimitives(null);
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.88)';
    ctx.lineWidth = 2.5;
    for (const w of geom.waters) {
      if (w.cx + w.rx + 90 < vLeft || w.cx - w.rx - 90 > vRight || w.cy + w.ry + 90 < vTop || w.cy - w.ry - 90 > vBottom) continue;
      ctx.beginPath();
      ctx.ellipse(w.cx, w.cy, w.rx + PLACEMENT_MARGINS.waterPadPx, w.ry + PLACEMENT_MARGINS.waterPadPx, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    for (const riv of geom.rivers) {
      const pts = riv.pts || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = (riv.width || 68) + PLACEMENT_MARGINS.waterPadPx * 2;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.stroke();
    }
    for (const rd of geom.roads) {
      if (rd.maxX + 120 < vLeft || rd.minX - 120 > vRight || rd.maxY + 120 < vTop || rd.minY - 120 > vBottom) continue;
      const pts = rd.points || [];
      if (pts.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i += 2) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = (rd.width || 62) + PLACEMENT_MARGINS.roadExtraPadPx * 2;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.24)';
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.92)';
    ctx.lineWidth = 2;
    for (const b of geom.buildings) {
      if (b.x + b.w + 80 < vLeft || b.x - 80 > vRight || b.y + b.h + 100 < vTop || b.y - 80 > vBottom) continue;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.fillRect(b.x - 16, b.y + b.h, b.w + 32, PLACEMENT_MARGINS.buildingFrontDoorPadPx);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
    }
    for (const cw of geom.cityWalls) {
      if (cw.x + cw.w < vLeft || cw.x > vRight || cw.y + cw.h < vTop || cw.y > vBottom) continue;
      ctx.fillRect(cw.x, cw.y, cw.w, cw.h);
      ctx.strokeRect(cw.x, cw.y, cw.w, cw.h);
    }
    ctx.fillStyle = 'rgba(34, 197, 94, 0.20)';
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.90)';
    ctx.lineWidth = 2;
    for (const n of geom.npcs) {
      if (n.x + 120 < vLeft || n.x - 120 > vRight || n.y + 120 < vTop || n.y - 120 > vBottom) continue;
      ctx.beginPath(); ctx.arc(n.x, n.y, PLACEMENT_MARGINS.npcMinDistPx, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    for (const c of geom.criticalCircles) {
      if (c.x + c.r < vLeft || c.x - c.r > vRight || c.y + c.r < vTop || c.y - c.r > vBottom) continue;
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Live Translucent Ghost Preview when placing an asset from the Library
  if (ed.placingAsset && ed.cursorWorld) {
    const a = ed.placingAsset;
    const maxDim = 220;
    const fit = (a.w > maxDim || a.h > maxDim) ? (maxDim / Math.max(a.w, a.h)) : 1;
    const gw = Math.max(32, Math.round((a.w || 128) * fit));
    const gh = Math.max(32, Math.round((a.h || 128) * fit));
    const gx = Math.round(ed.cursorWorld.x);
    const gy = Math.round(ed.cursorWorld.y);
    const img = getCustomSpriteImage(a.src);
    ctx.save();
    ctx.globalAlpha = 0.65;
    if (img) {
      drawGroundedTransformedSprite(ctx, img, gx, gy, gw, gh, {});
    } else {
      ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.fillRect(gx - gw * 0.5, gy - gh, gw, gh);
    }
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(gx - gw * 0.5, gy - gh, gw, gh);
    ctx.restore();
  }

  // 3. Selected Item Bright Gold Bounding Box + Ground Foot Line + Red Solid Collision Box!
  if (ed.selected && !ed.selected.hidden) {
    const it = ed.selected;
    const b = getItemBounds(it);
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

      // Ground-contact footY line (cyan) & anchor crosshair
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.left, b.anchorY);
      ctx.lineTo(b.left + b.w, b.anchorY);
      ctx.stroke();

      ctx.strokeStyle = '#ffeb3b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.anchorX - 10, b.anchorY); ctx.lineTo(b.anchorX + 10, b.anchorY);
      ctx.moveTo(b.anchorX, b.anchorY - 10); ctx.lineTo(b.anchorX, b.anchorY + 10);
      ctx.stroke();

      // Red Solid Collision Box preview when Solid is enabled!
      if (it.solid === true) {
        const cw = Math.max(12, Math.round(Number(it.colW) || b.w * 0.55));
        const ch = Math.max(12, Math.round(Number(it.colH) || Math.min(48, b.h * 0.28)));
        const cyBot = it._editorType === 'BUILDING'
          ? (it.y + (it.h || 90))
          : Math.round(b.anchorY + (Number(it.colOffsetY) || 0));
        const rx = it._editorType === 'BUILDING' ? it.x : Math.round(it.x - cw * 0.5);
        const rw = it._editorType === 'BUILDING' ? (it.w || 120) : cw;
        const rh = it._editorType === 'BUILDING' ? (it.h || 90) : ch;
        const ry = it._editorType === 'BUILDING' ? it.y : Math.round(cyBot - ch);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.30)';
        ctx.strokeStyle = '#ff1744';
        ctx.lineWidth = 2.5;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      }

      const tag = `${it.id} (${Math.round(it.x)}, ${Math.round(it.y)}) ×${Number((it.scale ?? 1).toFixed(2))} · ${normalizeRotationDeg(it.rotation || 0)}° · ${it.renderLayer === 'ground' ? 'ground' : 'ysort'}${it.solid === true ? ' · SOLID' : ''}`;
      ctx.font = '800 11.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const tw = Math.ceil(ctx.measureText(tag).width) + 16;
      ctx.fillStyle = 'rgba(18, 14, 10, 0.92)';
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
