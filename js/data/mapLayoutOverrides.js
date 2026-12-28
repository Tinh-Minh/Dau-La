// ============================================================================
// HARD-LOCKED MAP LAYOUT OVERRIDES (`js/data/mapLayoutOverrides.js`)
//
// Stores manual hand-tuned placements exported from the localhost `F9` Map
// Layout Editor. Applied automatically at map boot across `BUILDINGS`, `NPCS`,
// `DIORAMAS`, `PROPS`, and `GATES`.
//
// Security guarantee:
//   - Local draft storage (`localStorage['dtdl_dev_map_overrides']`) is ONLY
//     read on `localhost` / `127.0.0.1`. On Live Cloudflare Pages, ONLY the
//     committed `MAP_LAYOUT_OVERRIDES` object below is active.
// ============================================================================

export const LOCAL_OVERRIDE_STORAGE_KEY = 'dtdl_dev_map_overrides';

/**
 * Committed hard-locked layout overrides grouped by `mapId`.
 * Each entry: `{ id, type, x, y, scale, flipX, hidden }`
 */
export const MAP_LAYOUT_OVERRIDES = {
  thien_thanh: [],
  region_0: [],
  private_homestead: [],
  private_sect: [],
};

export function isLocalEditorHost() {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1';
}

export function resolveActiveMapId(G) {
  if (!G) return 'region_0';
  if (G.inHomestead) return 'private_homestead';
  if (G.inSect) return 'private_sect';
  if (G.inCelestialRealm) return 'celestial_realm';
  if (G.dungeon) return `dungeon_${G.dungeon.themeKey || 'default'}`;
  const px = G.P?.x ?? G.cam?.cx ?? 460;
  const py = G.P?.y ?? G.cam?.cy ?? 460;
  if (px >= 0 && px <= 1650 && py >= 0 && py <= 1650) return 'thien_thanh';
  const rId = Math.max(0, Math.min(9, Math.floor(px / 24000) + Math.floor(py / 24000) * 5));
  return `region_${rId}`;
}

export function readLocalDraftOverrides() {
  if (!isLocalEditorHost()) return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_OVERRIDE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalDraftOverrides(overridesObj) {
  if (!isLocalEditorHost()) return false;
  try {
    window.localStorage.setItem(LOCAL_OVERRIDE_STORAGE_KEY, JSON.stringify(overridesObj, null, 2));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalDraftOverrides() {
  if (!isLocalEditorHost()) return false;
  try {
    window.localStorage.removeItem(LOCAL_OVERRIDE_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns merged overrides: committed `MAP_LAYOUT_OVERRIDES` + local draft (localhost ONLY).
 */
export function getActiveMapLayoutOverrides() {
  const merged = {};
  const addList = (mapId, list) => {
    if (!Array.isArray(list)) return;
    if (!merged[mapId]) merged[mapId] = [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || !rec.id) continue;
      const idx = merged[mapId].findIndex((r) => r.id === rec.id);
      if (idx >= 0) merged[mapId][idx] = { ...merged[mapId][idx], ...rec };
      else merged[mapId].push({ ...rec });
    }
  };
  for (const mapId of Object.keys(MAP_LAYOUT_OVERRIDES)) {
    addList(mapId, MAP_LAYOUT_OVERRIDES[mapId]);
  }
  if (isLocalEditorHost()) {
    const localDraft = readLocalDraftOverrides();
    for (const mapId of Object.keys(localDraft)) {
      addList(mapId, localDraft[mapId]);
    }
  }
  return merged;
}

export function getMapOverrideIndex(mapId, overridesSource = null) {
  const all = overridesSource || getActiveMapLayoutOverrides();
  const list = all[mapId] || [];
  const byId = new Map();
  for (let i = 0; i < list.length; i++) {
    if (list[i]?.id) byId.set(list[i].id, list[i]);
  }
  return byId;
}

/**
 * Applies override entries cleanly in-place to an array of map items
 * (`BUILDINGS`, `NPCS`, `DIORAMAS`, `PROPS`, `GATES`), preserving original
 * base fields on `_baseLayout` so Reset / Undo always restores 100% accurately!
 */
export function applyLayoutOverridesToItems(mapId, items, defaultType = 'PROP', overridesSource = null) {
  if (!Array.isArray(items) || items.length === 0) return items;
  const byId = getMapOverrideIndex(mapId, overridesSource);

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it) continue;
    if (!it.id) {
      const sp = it.sprite || it.nm || it.name || 'item';
      it.id = `${defaultType.toLowerCase()}_${sp}_${Math.round(it.x || 0)}_${Math.round(it.y || 0)}_${i}`;
    }
    if (!it._editorType) it._editorType = defaultType;
    if (!it._baseLayout) {
      it._baseLayout = {
        x: it.x,
        y: it.y,
        w: it.w,
        h: it.h,
        drawW: it.drawW,
        drawH: it.drawH,
        scale: it.scale ?? 1,
        flipX: Boolean(it.flipX),
        hidden: Boolean(it.hidden),
      };
    }

    const base = it._baseLayout;
    const ov = byId.get(it.id);
    if (ov) {
      if (Number.isFinite(ov.x)) it.x = Math.round(ov.x);
      if (Number.isFinite(ov.y)) it.y = Math.round(ov.y);
      const sc = Number.isFinite(ov.scale) && ov.scale > 0 ? Number(ov.scale) : base.scale;
      it.scale = sc;
      const ratio = sc / (base.scale || 1);
      if (Number.isFinite(base.w)) it.w = Math.max(8, Math.round(base.w * ratio));
      if (Number.isFinite(base.h)) it.h = Math.max(8, Math.round(base.h * ratio));
      if (Number.isFinite(base.drawW)) it.drawW = Math.max(8, Math.round(base.drawW * ratio));
      if (Number.isFinite(base.drawH)) it.drawH = Math.max(8, Math.round(base.drawH * ratio));
      if (typeof ov.flipX === 'boolean') it.flipX = ov.flipX;
      if (typeof ov.hidden === 'boolean') it.hidden = ov.hidden;
    } else {
      // Restore cleanly to base when override is cleared
      it.x = base.x;
      it.y = base.y;
      if (Number.isFinite(base.w)) it.w = base.w;
      if (Number.isFinite(base.h)) it.h = base.h;
      if (Number.isFinite(base.drawW)) it.drawW = base.drawW;
      if (Number.isFinite(base.drawH)) it.drawH = base.drawH;
      it.scale = base.scale;
      it.flipX = base.flipX;
      it.hidden = base.hidden;
    }
  }
  return items;
}

/**
 * Generates a complete, drop-in `js/data/mapLayoutOverrides.js` module string
 * ready to download & overwrite directly in the repo (preserves 100% of exports!).
 */
export function generateOverridesModuleSource(overridesObj) {
  const clean = {
    thien_thanh: [],
    region_0: [],
    private_homestead: [],
    private_sect: [],
  };
  for (const [mapId, list] of Object.entries(overridesObj || {})) {
    if (!Array.isArray(list)) continue;
    clean[mapId] = list
      .filter((r) => r && r.id)
      .map((r) => ({
        id: String(r.id),
        type: String(r.type || 'PROP'),
        x: Math.round(Number(r.x) || 0),
        y: Math.round(Number(r.y) || 0),
        scale: Number((Number(r.scale) || 1).toFixed(2)),
        flipX: Boolean(r.flipX),
        hidden: Boolean(r.hidden),
      }));
  }
  const serialized = JSON.stringify(clean, null, 2);
  return [
    '// Auto-exported from Localhost F9 Map Layout Editor',
    '// Overwrite js/data/mapLayoutOverrides.js directly to lock all custom placements permanently.',
    '',
    `export const LOCAL_OVERRIDE_STORAGE_KEY = '${LOCAL_OVERRIDE_STORAGE_KEY}';`,
    '',
    `export const MAP_LAYOUT_OVERRIDES = ${serialized};`,
    '',
    `export ${isLocalEditorHost.toString()}`,
    '',
    `export ${resolveActiveMapId.toString()}`,
    '',
    `export ${readLocalDraftOverrides.toString()}`,
    '',
    `export ${writeLocalDraftOverrides.toString()}`,
    '',
    `export ${clearLocalDraftOverrides.toString()}`,
    '',
    `export ${getActiveMapLayoutOverrides.toString()}`,
    '',
    `export ${getMapOverrideIndex.toString()}`,
    '',
    `export ${applyLayoutOverridesToItems.toString()}`,
    '',
    `export ${generateOverridesModuleSource.toString()}`,
    '',
  ].join('\n');
}
