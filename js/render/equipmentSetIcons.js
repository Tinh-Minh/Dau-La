// ============================================================================
// EQUIPMENT SET ICON RESOLVER (`js/render/equipmentSetIcons.js`)
//
// Dedicated per-set icon system for the 40 Xianxia Equipment Sets (`SET_01` -> `SET_40`):
//   - ALL 40/40 Sets (`SET_01` -> `SET_40`, Lots 1..4 COMPLETE):
//     480 cohesive, alpha-clean 128x128 PNG icons under `assets/sprites/items/sets/set_01..40/<slot>.png`
//   - Emergency SVG fallback is kept purely as a defensive offline guard if an asset fails to load.
//   - Normal (non-set) items fall back cleanly to `assets/sprites/<icon>.png`.
// ============================================================================

import { getSetDefinition, SET_ARCHETYPE_GROUPS } from '../data/equipmentSets40.js';

export const SET_ICON_SLOTS = Object.freeze([
  'weapon', 'helm', 'armor', 'pants',
  'boots', 'bracer', 'belt', 'necklace',
  'ring', 'pendant', 'talisman', 'soulbone',
]);

export const LOT1_PNG_SET_IDS = Object.freeze(new Set([
  'SET_01', 'SET_02', 'SET_03', 'SET_04', 'SET_05',
  'SET_06', 'SET_07', 'SET_08', 'SET_09', 'SET_10',
]));

export const LOT2_PNG_SET_IDS = Object.freeze(new Set([
  'SET_11', 'SET_12', 'SET_13', 'SET_14', 'SET_15',
  'SET_16', 'SET_17', 'SET_18', 'SET_19', 'SET_20',
]));

export const LOT3_PNG_SET_IDS = Object.freeze(new Set([
  'SET_21', 'SET_22', 'SET_23', 'SET_24', 'SET_25',
  'SET_26', 'SET_27', 'SET_28', 'SET_29', 'SET_30',
]));

export const LOT4_PNG_SET_IDS = Object.freeze(new Set([
  'SET_31', 'SET_32', 'SET_33', 'SET_34', 'SET_35',
  'SET_36', 'SET_37', 'SET_38', 'SET_39', 'SET_40',
]));

export const REAL_PNG_SET_IDS = Object.freeze(new Set([
  ...LOT1_PNG_SET_IDS,
  ...LOT2_PNG_SET_IDS,
  ...LOT3_PNG_SET_IDS,
  ...LOT4_PNG_SET_IDS,
]));

const DEFAULT_SLOT_FALLBACK = {
  talisman: 'ico_talisman',
  weapon: 'visual_wpn_0',
  bracer: 'ico_bracer',
  boots: 'ico_boots',
  helm: 'ico_helm',
  armor: 'ico_armor',
  pants: 'ico_boots',
  belt: 'ico_belt',
  ring: 'ico_ring',
  necklace: 'ico_necklace',
  pendant: 'ico_pendant',
  soulbone: 'ico_soulbone',
};

const GROUP_PALETTE = Object.freeze(
  Object.fromEntries(SET_ARCHETYPE_GROUPS.map((g) => [g.id, g.color]))
);

const _svgFallbackCache = new Map();

export function normalizeSetFolderName(setId) {
  const m = String(setId || '').match(/^SET_(\d{1,2})$/i);
  if (!m) return null;
  const num = String(Math.max(1, Math.min(40, parseInt(m[1], 10)))).padStart(2, '0');
  return `set_${num}`;
}

export function getSetIconPath(setId, slot) {
  const folder = normalizeSetFolderName(setId);
  const safeSlot = SET_ICON_SLOTS.includes(slot) ? slot : 'armor';
  if (!folder) return null;
  return `assets/sprites/items/sets/${folder}/${safeSlot}.png`;
}

export function hasRealSetIconPng(setId) {
  return Boolean(setId && REAL_PNG_SET_IDS.has(String(setId).toUpperCase()));
}

function buildSlotSvgPaths(slot, primary, accent) {
  switch (slot) {
    case 'weapon':
      return `<path d="M98 22L44 76l-8-8L90 14l14-4-6 12z" fill="${accent}" stroke="#1c120a" stroke-width="4"/><path d="M36 68l24 24-8 8-24-24z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M36 86L20 102l6 6 16-16z" fill="${primary}" stroke="#1c120a" stroke-width="4"/>`;
    case 'helm':
      return `<path d="M28 74c0-26 16-44 36-44s36 18 36 44l-8 22H36L28 74z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M52 24l12-10 12 10-4 20H56z" fill="${accent}" stroke="#1c120a" stroke-width="3.5"/><path d="M40 72h48v10H40z" fill="${accent}" stroke="#1c120a" stroke-width="3"/>`;
    case 'armor':
      return `<path d="M34 26l16-8h28l16 8 14 22-14 14-6-8v48H40V54l-6 8-14-14z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M52 34h24l-4 32H56z" fill="${accent}" stroke="#1c120a" stroke-width="3"/><circle cx="64" cy="48" r="7" fill="#fff6d6" stroke="#1c120a" stroke-width="2.5"/>`;
    case 'pants':
      return `<path d="M38 24h52l6 80H72l-8-46-8 46H32z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M38 24h52v14H38z" fill="${accent}" stroke="#1c120a" stroke-width="3"/>`;
    case 'boots':
      return `<path d="M30 28h24v52l14 10v14H24V86l6-8V28z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M70 36h22v44l12 10v14H66V86l4-8V36z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M30 34h24v10H30zm40 8h22v10H70z" fill="${accent}" stroke="#1c120a" stroke-width="2.5"/>`;
    case 'bracer':
      return `<path d="M30 34l18-10 12 8-6 62-22 6z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><path d="M74 28l22 6 4 62-20 8-10-10z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><circle cx="46" cy="60" r="6" fill="${accent}"/><circle cx="84" cy="60" r="6" fill="${accent}"/>`;
    case 'belt':
      return `<rect x="18" y="48" width="92" height="32" rx="12" fill="${primary}" stroke="#1c120a" stroke-width="4"/><rect x="48" y="42" width="32" height="44" rx="8" fill="${accent}" stroke="#1c120a" stroke-width="4"/><circle cx="64" cy="64" r="8" fill="#fff6d6" stroke="#1c120a" stroke-width="2.5"/>`;
    case 'necklace':
      return `<path d="M32 30c0 34 14 54 32 54s32-20 32-54" fill="none" stroke="${accent}" stroke-width="7" stroke-linecap="round"/><polygon points="64,74 78,94 64,112 50,94" fill="${primary}" stroke="#1c120a" stroke-width="4"/><circle cx="64" cy="94" r="6" fill="#fff6d6"/>`;
    case 'ring':
      return `<circle cx="64" cy="72" r="28" fill="none" stroke="${accent}" stroke-width="11"/><circle cx="64" cy="72" r="28" fill="none" stroke="#1c120a" stroke-width="3"/><polygon points="64,22 80,42 64,56 48,42" fill="${primary}" stroke="#1c120a" stroke-width="4"/>`;
    case 'pendant':
      return `<circle cx="64" cy="56" r="26" fill="${primary}" stroke="#1c120a" stroke-width="4"/><circle cx="64" cy="56" r="13" fill="${accent}" stroke="#1c120a" stroke-width="3"/><path d="M64 82v28M56 88l-4 20M72 88l4 20" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>`;
    case 'talisman':
      return `<polygon points="64,18 102,42 102,86 64,110 26,86 26,42" fill="${primary}" stroke="#1c120a" stroke-width="4"/><circle cx="64" cy="64" r="18" fill="${accent}" stroke="#1c120a" stroke-width="3.5"/><circle cx="64" cy="64" r="7" fill="#fff6d6"/>`;
    case 'soulbone':
    default:
      return `<path d="M34 32c-10 0-12 14-4 20l44 44c6 8 20 6 20-4 0-6-4-10-8-12 8-2 10-14 2-18-6-4-12 0-14 4L46 38c4-4 4-12-4-14-4-2-8 2-8 8z" fill="${primary}" stroke="#1c120a" stroke-width="4"/><circle cx="64" cy="64" r="9" fill="${accent}" stroke="#1c120a" stroke-width="3"/>`;
  }
}

export function getSetVectorFallbackUri(setId, slot) {
  const key = `${setId}:${slot}`;
  if (_svgFallbackCache.has(key)) return _svgFallbackCache.get(key);
  const def = getSetDefinition(setId);
  const primary = GROUP_PALETTE[def?.group] || '#9A540C';
  const tierAccents = ['#d8d0c0', '#7fd8a0', '#6fb6ff', '#d490ff', '#ffd56b', '#ff8c66'];
  const accent = tierAccents[Math.max(0, Math.min(5, def?.tier || 1))] || '#ffd56b';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">${buildSlotSvgPaths(slot, primary, accent)}</svg>`;
  const uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  _svgFallbackCache.set(key, uri);
  return uri;
}

/**
 * Single Source of Truth for ANY item icon `<img src="...">` across Bag, Paperdoll,
 * Warehouse, Shop, Forge, Profile, Market & Direct Trade.
 */
export function getEquipmentItemIconSrc(item) {
  if (!item) return 'assets/sprites/ico_chest.png';
  if (item.setId) {
    if (hasRealSetIconPng(item.setId)) {
      return item.iconPath || getSetIconPath(item.setId, item.s) || 'assets/sprites/ico_armor.png';
    }
    return getSetVectorFallbackUri(item.setId, item.s);
  }
  if (item.iconPath && typeof item.iconPath === 'string') {
    return item.iconPath;
  }
  const key = item.icon || DEFAULT_SLOT_FALLBACK[item.s] || 'ico_chest';
  if (key.startsWith('assets/') || key.startsWith('data:')) return key;
  return `assets/sprites/${key}.png`;
}

export function getSetBadgeInfo(item) {
  if (!item || !item.setId) return null;
  const def = getSetDefinition(item.setId);
  if (!def) return null;
  const color = GROUP_PALETTE[def.group] || '#C89B4B';
  return {
    setId: def.id,
    name: def.name,
    color,
  };
}

