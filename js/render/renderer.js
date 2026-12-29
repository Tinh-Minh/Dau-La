import { getEquippedSkill } from '../systems/skillLoadout.js';
import { getAllOverworldNpcs } from '../entities/npc.js';
import { getNpcPersonality, getPersonalityRevealState } from '../systems/npcPersonality.js';
import { drawDayNightTint, getSyncedWeatherAt, getSyncedOceanCycle, getWorldClockInfo } from '../core/worldClock.js';
import { SECT_OVERWORLD_GATE, renderSectWorld } from '../systems/sectSystem.js';
import { HOMESTEAD_OVERWORLD_GATE, renderHomesteadWorld } from '../systems/homestead.js';
import { renderGatherNodes, renderInWorldFishing } from '../systems/lifeSkills.js';
import { isPortalClosed, getPortalCoords } from '../systems/portalManager.js';
import { getVisibleRemotePlayers, getVisibleRemoteCompanions } from '../services/realtimeMultiplayer.js';
import { drawSkeletonEntity } from '../systems/skeletonSummonSystem.js';
import {
  REGIONS,
  BRIDGES,
  CHASM_RECTS,
  SEA_ISLETS,
  WATERS,
  RIVERS,
  RIVER_BRIDGES,
  SUB_BIOMES,
  ROADS,
  MOUNTAIN_RANGES,
  WATERFALLS,
  AMBIENT_CREATURES,
  SMOKE_EMITTERS,
  CAMPFIRES,
  NPCS,
  PORTALS,
  BUILDINGS,
  CITY_WALLS,
  THUNDER_PILLARS,
  ASCENSION_ALTAR,
  getRegionAt,
} from '../config/worldData.js';
import { drawMergedRoadsMultiPassInChunk, drawDetailedRiverBridge } from '../world/roadAndBridgeSystem.js';
import { drawNaturalRiverInChunk } from '../world/mountainAndWaterSystem.js';
import { renderContinuousWaterSystems, drawContinuousWaterfall, isBoxInViewport } from './waterAnimationSystem.js';
import { drawActiveMobaEntities } from './skillVfxEngine.js';
import { stampFastGlow } from './vfxPool.js';
import { drawAmbientWorldLife } from '../world/dioramaClusters.js';
import { drawWorldClimateEffects, drawScreenClimateOverlay } from '../systems/biomeWeather.js';
import { renderOpenWorldSects } from '../systems/openWorldSect.js';
import { renderDungeonWorldRich, renderDungeon100World, renderDungeon100Overlay, hideDungeonHudBar } from '../systems/dungeonEngine.js';
import { getActiveGlobalPortalBanner } from '../systems/dungeonPortalScheduler.js';
import { TRIB_RADIUS } from '../systems/tribulation.js';
import { renderCelestialRealm } from '../systems/celestialRealm.js';
import { MARKET_ZONE_THIEN_THANH } from '../systems/stallSystem.js';
import { renderArenaStageAndFighters } from '../systems/arena.js';
import { ITEM_COLORS } from '../config/items.js';
import { WILD_CAPTURE_TIME, WILD_MAX_SLOTS } from '../systems/spiritVein.js';
import { assets, getPlayerOutfitSprite, getPlayerWeaponSprite, shouldFlipSprite } from '../core/assetLoader.js';
import { getBasicAttackProfile } from '../config/basicAttackProfiles.js';
import { getActiveMount } from '../systems/mounts.js';
import { drawAnimatedMount } from '../systems/mountAnimator.js';
import { getWeaponAuraProfile } from '../systems/forging.js';
import { guardMax } from '../entities/player.js';
import { drawFX, drawPlayerSpiritRings, drawGroundRing, drawRootedVines } from './vfx.js';
import { drawHUD, getMobileHudSafeZone } from './hud.js';
import { renderLocomotionEffects } from '../systems/locomotion8Dir.js';
import { drawHero8Dir } from './hero8DirRenderer.js';
import { drawCultivationAuraBack } from './cultivationAuraSystem.js';
import { drawCharacterUnified, formatCharacterOverheadLabel } from './unifiedCharacterRenderer.js';
import { getPkNameStyle } from '../systems/pkKarmaSystem.js';
import { getCharacterVisualBundle } from './characterAppearanceRegistry.js';
import { SOULS } from '../config/souls.js';
import {
  paintOrganicChunkGround,
  paintOrganicBeachRim,
  paintOrganicCityFlagstone,
  drawCoastalSurfAndCloudShadows,
  drawGroundDecalsAndFootprints,
  enqueueParadiseSceneryProps,
  enqueueCustomMapItems,
  drawQueuedAmbientLights,
  renderThemedDungeonWorld,
  renderDungeonParadiseArtOverlay,
  drawBiomeAtmosphereParticles,
} from './worldParadiseArtPass.js';
import { drawGroundedTransformedSprite, inferDefaultRenderLayer } from '../data/mapLayoutOverrides.js';
import { renderMapLayoutEditorOverlay } from '../dev/mapLayoutEditor.js';

const CHUNK_SIZE = 512;
const TILE_SIZE = 128;
const MAX_CHUNKS = 22;
const chunkCache = new Map();
let cachedTileVersion = -1;

// O(1) Spatial Hash Grid (1024px cells) for dense props & groundDetails -> rock-solid 60 FPS!
const PROP_CELL_SIZE = 1024;
let _cachedPropsRef = null;
let _propsGrid = null;
let _cachedDetailsRef = null;
let _detailsGrid = null;

export function invalidatePropSpatialGrids() {
  _cachedPropsRef = null;
  _propsGrid = null;
  _cachedDetailsRef = null;
  _detailsGrid = null;
}

function buildSpatialGrid(list) {
  const grid = new Map();
  if (!Array.isArray(list)) return grid;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.y)) continue;
    const key = `${Math.floor(item.x / PROP_CELL_SIZE)},${Math.floor(item.y / PROP_CELL_SIZE)}`;
    let arr = grid.get(key);
    if (!arr) { arr = []; grid.set(key, arr); }
    arr.push(item);
  }
  return grid;
}

function querySpatialGrid(list, isProps, vLeft, vRight, vTop, vBottom) {
  let grid;
  if (isProps) {
    if (_cachedPropsRef !== list) { _cachedPropsRef = list; _propsGrid = buildSpatialGrid(list); }
    grid = _propsGrid;
  } else {
    if (_cachedDetailsRef !== list) { _cachedDetailsRef = list; _detailsGrid = buildSpatialGrid(list); }
    grid = _detailsGrid;
  }
  const x0 = Math.floor((vLeft - 140) / PROP_CELL_SIZE);
  const x1 = Math.floor((vRight + 140) / PROP_CELL_SIZE);
  const y0 = Math.floor((vTop - 140) / PROP_CELL_SIZE);
  const y1 = Math.floor((vBottom + 140) / PROP_CELL_SIZE);
  const out = [];
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const bucket = grid.get(`${gx},${gy}`);
      if (bucket) {
        for (let i = 0; i < bucket.length; i++) out.push(bucket[i]);
      }
    }
  }
  return out;
}

function hash2D(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function evictChunksOutsideRegions(activeRegions) {
  if (!Array.isArray(activeRegions) || activeRegions.length === 0) return 0;
  const pad = CHUNK_SIZE * 1.5;
  let removed = 0;
  for (const key of chunkCache.keys()) {
    const parts = key.split(',');
    const wx = Number(parts[0]) * CHUNK_SIZE;
    const wy = Number(parts[1]) * CHUNK_SIZE;
    let keep = false;
    for (let i = 0; i < activeRegions.length; i++) {
      const r = activeRegions[i];
      if (wx + CHUNK_SIZE >= r.x - pad && wx <= r.x + r.w + pad &&
          wy + CHUNK_SIZE >= r.y - pad && wy <= r.y + r.h + pad) {
        keep = true;
        break;
      }
    }
    if (!keep) {
      chunkCache.delete(key);
      removed++;
    }
  }
  return removed;
}

function getChunk(cx, cy) {
  if (assets.tileVersion !== cachedTileVersion) {
    chunkCache.clear();
    cachedTileVersion = assets.tileVersion;
  }

  const key = `${cx},${cy}`;
  if (chunkCache.has(key)) {
    const val = chunkCache.get(key);
    chunkCache.delete(key);
    chunkCache.set(key, val);
    return val;
  }

  const c = document.createElement('canvas');
  c.width = CHUNK_SIZE;
  c.height = CHUNK_SIZE;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const wx = cx * CHUNK_SIZE;
  const wy = cy * CHUNK_SIZE;

  // Genshin-style Deep Great Ocean base (replaces dark chasm void!)
  const seaGrad = g.createLinearGradient(0, 0, CHUNK_SIZE, CHUNK_SIZE);
  seaGrad.addColorStop(0, '#0d4e78');
  seaGrad.addColorStop(0.5, '#105c8c');
  seaGrad.addColorStop(1, '#0b4469');
  g.fillStyle = seaGrad;
  g.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);

  // Subtle baked ocean bathymetry wave streaks
  g.strokeStyle = 'rgba(130, 224, 245, 0.10)';
  g.lineWidth = 2;
  for (let wyOff = 32; wyOff < CHUNK_SIZE; wyOff += 64) {
    g.beginPath();
    for (let wxOff = 0; wxOff <= CHUNK_SIZE; wxOff += 32) {
      const waveY = wyOff + Math.sin((wx + wxOff) * 0.014 + (wy + wyOff) * 0.008) * 7;
      if (wxOff === 0) g.moveTo(wxOff, waveY);
      else g.lineTo(wxOff, waveY);
    }
    g.stroke();
  }

  // Helper to trace organic coastline polygon shifted into chunk space
  const tracePoly = (pts) => {
    g.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i][0] - wx;
      const py = pts[i][1] - wy;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
  };

  for (const r of REGIONS) {
    if (r.x + r.w + 380 <= wx || r.x - 380 >= wx + CHUNK_SIZE || r.y + r.h + 380 <= wy || r.y - 380 >= wy + CHUNK_SIZE) continue;
    const poly = r.landPoly;

    // Layer 1: Turquoise Shallow Coastal Surf & Foam Halo outside coastline
    if (poly && poly.length >= 3) {
      g.save();
      g.lineJoin = 'round';
      tracePoly(poly);
      g.strokeStyle = 'rgba(26, 152, 189, 0.72)';
      g.lineWidth = 220;
      g.stroke();
      g.strokeStyle = 'rgba(62, 206, 224, 0.85)';
      g.lineWidth = 128;
      g.stroke();
      g.strokeStyle = 'rgba(225, 250, 255, 0.52)';
      g.lineWidth = 34;
      g.stroke();
      g.restore();
    }

    // Layer 2: Organic Continent Landmass clipped to coastline
    g.save();
    if (poly && poly.length >= 3) {
      tracePoly(poly);
      g.clip();
    } else {
      const rx0 = Math.max(0, r.x - wx);
      const ry0 = Math.max(0, r.y - wy);
      g.beginPath();
      g.rect(rx0, ry0, Math.min(CHUNK_SIZE, r.x + r.w - wx) - rx0, Math.min(CHUNK_SIZE, r.y + r.h - wy) - ry0);
      g.clip();
    }

    g.fillStyle = r.bg;
    g.fillRect(0, 0, CHUNK_SIZE, CHUNK_SIZE);

    const tiles = r.tiles || ['tile_grass_1'];
    const tx0 = Math.floor(wx / TILE_SIZE);
    const ty0 = Math.floor(wy / TILE_SIZE);
    const tx1 = Math.ceil((wx + CHUNK_SIZE) / TILE_SIZE);
    const ty1 = Math.ceil((wy + CHUNK_SIZE) / TILE_SIZE);

    for (let ty = ty0; ty < ty1; ty++) {
      for (let tx = tx0; tx < tx1; tx++) {
        const rnd = hash2D(tx, ty);
        const tileKey = tiles.length > 1 && rnd > 0.62 ? tiles[1] : tiles[0];
        const img = assets.getImage(tileKey);
        if (img) {
          g.drawImage(img, tx * TILE_SIZE - wx, ty * TILE_SIZE - wy, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // Layer 1B: Anti-Tiling Organic Hand-Painted Ground Blending (baked into 512x512 chunk!)
    paintOrganicChunkGround(g, r, wx, wy, CHUNK_SIZE);

    // Layer 2B: Baked Nested Sub-Biomes (Terraced Fields, Flower Hills, Dark Forest Canopy Shade, Swamps, Lava Rifts, Ice)
    for (let si = 0; si < (SUB_BIOMES || []).length; si++) {
      const sb = SUB_BIOMES[si];
      if (sb.regionId !== r.id) continue;
      if (sb.cx + sb.rx * 1.25 < wx || sb.cx - sb.rx * 1.25 > wx + CHUNK_SIZE ||
          sb.cy + sb.ry * 1.25 < wy || sb.cy - sb.ry * 1.25 > wy + CHUNK_SIZE) continue;
      const scx = sb.cx - wx;
      const scy = sb.cy - wy;
      g.save();
      const sGrad = g.createRadialGradient(scx, scy, Math.min(sb.rx, sb.ry) * 0.15, scx, scy, Math.max(sb.rx, sb.ry));
      sGrad.addColorStop(0, sb.tint || 'rgba(0,0,0,0.18)');
      sGrad.addColorStop(0.76, sb.tint || 'rgba(0,0,0,0.12)');
      sGrad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = sGrad;
      g.beginPath();
      g.ellipse(scx, scy, sb.rx * 1.08, sb.ry * 1.08, 0, 0, Math.PI * 2);
      g.fill();

      // Baked organic terrain motifs inside each sub-biome (zero per-frame cost!)
      g.clip();
      if (sb.pattern === 'terrace') {
        g.strokeStyle = 'rgba(214, 186, 98, 0.34)';
        g.lineWidth = 4;
        for (let rowY = -32; rowY < CHUNK_SIZE + 64; rowY += 46) {
          g.beginPath();
          for (let rx = 0; rx <= CHUNK_SIZE; rx += 32) {
            const ty = rowY + Math.sin((wx + rx) * 0.008) * 14;
            if (rx === 0) g.moveTo(rx, ty);
            else g.lineTo(rx, ty);
          }
          g.stroke();
        }
      } else if (sb.pattern === 'flower') {
        const cols = ['rgba(255,148,184,0.45)', 'rgba(255,224,102,0.44)', 'rgba(214,162,255,0.40)', 'rgba(255,250,232,0.42)'];
        for (let fy = 16; fy < CHUNK_SIZE; fy += 48) {
          for (let fx = 16; fx < CHUNK_SIZE; fx += 48) {
            const h = hash2D(Math.floor((wx + fx) / 24), Math.floor((wy + fy) / 24));
            if (h > 0.35) {
              g.fillStyle = cols[Math.floor(h * 17) % cols.length];
              g.beginPath();
              g.arc(fx + (h - 0.5) * 26, fy + (hash2D(fx, fy) - 0.5) * 24, 3 + h * 3.5, 0, Math.PI * 2);
              g.fill();
            }
          }
        }
      } else if (sb.pattern === 'canopy') {
        // Dark Forest dappled canopy shadow + filtered sunbeams
        for (let dy = 24; dy < CHUNK_SIZE; dy += 88) {
          for (let dx = 24; dx < CHUNK_SIZE; dx += 88) {
            const h = hash2D(Math.floor((wx + dx) / 64), Math.floor((wy + dy) / 64));
            g.fillStyle = h > 0.62 ? 'rgba(196, 242, 162, 0.11)' : 'rgba(8, 22, 16, 0.22)';
            g.beginPath();
            g.ellipse(dx, dy, 26 + h * 18, 18 + h * 12, h * 3, 0, Math.PI * 2);
            g.fill();
          }
        }
      } else if (sb.pattern === 'swamp') {
        for (let dy = 32; dy < CHUNK_SIZE; dy += 96) {
          for (let dx = 32; dx < CHUNK_SIZE; dx += 96) {
            const h = hash2D(Math.floor((wx + dx) / 72), Math.floor((wy + dy) / 72));
            if (h > 0.42) {
              g.fillStyle = 'rgba(72, 118, 66, 0.36)';
              g.beginPath();
              g.ellipse(dx, dy, 32 + h * 20, 18 + h * 12, h, 0, Math.PI * 2);
              g.fill();
            }
          }
        }
      } else if (sb.pattern === 'lava') {
        g.strokeStyle = 'rgba(255, 112, 42, 0.42)';
        g.lineWidth = 4;
        for (let ly = 40; ly < CHUNK_SIZE; ly += 110) {
          g.beginPath();
          g.moveTo(0, ly);
          g.lineTo(CHUNK_SIZE * 0.4, ly + 18);
          g.lineTo(CHUNK_SIZE * 0.75, ly - 14);
          g.lineTo(CHUNK_SIZE, ly + 10);
          g.stroke();
        }
      }
      g.restore();
    }

    // Layer 2C: Baked 4-Layer Winding Inland Freshwater Rivers (Mossy stone banks + shallow shelf + deep channel)
    for (let ri = 0; ri < (RIVERS || []).length; ri++) {
      const riv = RIVERS[ri];
      if (riv.regionId !== r.id) continue;
      drawNaturalRiverInChunk(g, riv, wx, wy, CHUNK_SIZE);
    }

    // Layer 3: Golden Sandy Beach Rim along interior coast (Genshin Impact warm sunlit sand!)
    if (poly && poly.length >= 3) {
      g.save();
      g.lineJoin = 'round';
      tracePoly(poly);
      g.strokeStyle = r.id === 8 ? 'rgba(210, 236, 248, 0.78)' : (r.id === 6 ? 'rgba(138, 92, 74, 0.72)' : 'rgba(236, 212, 149, 0.90)');
      g.lineWidth = 175;
      g.stroke();
      g.strokeStyle = r.id === 8 ? 'rgba(235, 248, 255, 0.92)' : (r.id === 6 ? 'rgba(164, 112, 86, 0.84)' : 'rgba(245, 227, 174, 0.96)');
      g.lineWidth = 88;
      g.stroke();
      paintOrganicBeachRim(g, r, wx, wy, CHUNK_SIZE, tracePoly);
      // Subtle coastal pebbles / coral dots along shoreline
      for (let i = 0; i < poly.length; i++) {
        const px = poly[i][0] - wx;
        const py = poly[i][1] - wy;
        if (px < -100 || px > CHUNK_SIZE + 100 || py < -100 || py > CHUNK_SIZE + 100) continue;
        const h1 = hash2D(i * 13 + r.id, r.id * 7 + 3);
        g.fillStyle = h1 > 0.6 ? 'rgba(255, 138, 128, 0.55)' : 'rgba(122, 108, 86, 0.45)';
        g.beginPath();
        g.ellipse(px + (h1 - 0.5) * 40, py + (hash2D(i, r.id + 11) - 0.5) * 40, 8 + h1 * 7, 5 + h1 * 4, h1 * 3, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    const roadImg = assets.getImage('tile_road_cobble');
    const roadPattern = roadImg ? g.createPattern(roadImg, 'repeat') : null;
    const regionRoads = ROADS.filter((rd) => rd.regionId === r.id);
    drawMergedRoadsMultiPassInChunk(g, regionRoads, wx, wy, CHUNK_SIZE, roadPattern);

    const ct = r.cityRect;
    if (ct.x + ct.w > wx && ct.x < wx + CHUNK_SIZE && ct.y + ct.h > wy && ct.y < wy + CHUNK_SIZE) {
      const cx0 = Math.max(0, ct.x - wx);
      const cy0 = Math.max(0, ct.y - wy);
      const cx1 = Math.min(CHUNK_SIZE, ct.x + ct.w - wx);
      const cy1 = Math.min(CHUNK_SIZE, ct.y + ct.h - wy);
      const drewOrganicCity = paintOrganicCityFlagstone(g, r, wx, wy, cx0, cy0, cx1, cy1);
      const cityImg = !drewOrganicCity ? assets.getImage(r.cityTile || 'tile_city_stone') : null;
      if (drewOrganicCity) {
        // Painted organic imperial flagstones + subtle golden wash baked cleanly into chunk
      } else if (cityImg) {
        g.save();
        g.beginPath();
        g.rect(cx0, cy0, cx1 - cx0, cy1 - cy0);
        g.clip();
        for (let ty = Math.floor((wy + cy0) / TILE_SIZE); ty < Math.ceil((wy + cy1) / TILE_SIZE); ty++) {
          for (let tx = Math.floor((wx + cx0) / TILE_SIZE); tx < Math.ceil((wx + cx1) / TILE_SIZE); tx++) {
            g.drawImage(cityImg, tx * TILE_SIZE - wx, ty * TILE_SIZE - wy, TILE_SIZE, TILE_SIZE);
          }
        }
        if (r.id !== 0) {
          g.fillStyle = r.accent;
          g.globalAlpha = 0.28;
          g.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
          g.globalAlpha = 1;
        }
        g.restore();
      } else {
        g.fillStyle = r.accent;
        g.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
      }
    }

    g.restore();
  }

  // Layer 4: Archipelago Satellite Islets inside the Great Ocean straits
  for (const isl of (SEA_ISLETS || [])) {
    if (isl.cx + isl.rx + 180 < wx || isl.cx - isl.rx - 180 > wx + CHUNK_SIZE ||
        isl.cy + isl.ry + 180 < wy || isl.cy - isl.ry - 180 > wy + CHUNK_SIZE) continue;
    g.save();
    g.lineJoin = 'round';
    tracePoly(isl.pts);
    g.strokeStyle = 'rgba(56, 202, 224, 0.78)';
    g.lineWidth = 76;
    g.stroke();
    g.strokeStyle = 'rgba(225, 250, 255, 0.55)';
    g.lineWidth = 18;
    g.stroke();
    g.fillStyle = '#ead496';
    g.fill();
    g.clip();
    // Lush green/biome crown in islet center
    g.fillStyle = isl.bg || '#5a7d4a';
    g.beginPath();
    g.ellipse(isl.cx - wx, isl.cy - wy, isl.rx * 0.62, isl.ry * 0.62, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  chunkCache.set(key, c);
  if (chunkCache.size > MAX_CHUNKS) {
    const oldest = chunkCache.keys().next().value;
    chunkCache.delete(oldest);
  }
  return c;
}


// Ultra Instinct style rising energy aura for high-realm NPCs & Bosses (ZERO dashed yellow circles, ZERO '+' crosses!)
function drawHighRealmAura(ctx, lv, x, y, feetY, now, isDeity = false) {
  if (!isDeity && (!lv || lv < 19)) return;
  drawCultivationAuraBack(ctx, x, feetY, lv, now, { ascended: !!isDeity, scale: 0.92, showAura: true });
}

function drawShadow(ctx, x, y, rx, ry) {
  ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawGuardShieldFX(ctx, t, x, y, r, isPlayer = false, now = 0) {
  const showShield = (t.guardFlash || 0) > 0 || (isPlayer && (t.buff > 0 || t.med));
  if (!showShield) return;
  const m = guardMax(t);
  const q = t.gq == null ? m : t.gq;
  if (q <= 0 || m <= 0) return;

  const alpha = (t.guardFlash || 0) > 0
    ? Math.min(0.68, (t.guardFlash / 1.2) * 0.72)
    : 0.28 + Math.sin(now * 5) * 0.08;

  ctx.save();
  const grad = ctx.createRadialGradient(x, y - 6, r * 0.3, x, y - 6, r + 14);
  grad.addColorStop(0, 'rgba(130, 235, 255, 0)');
  grad.addColorStop(0.75, `rgba(110, 225, 255, ${alpha * 0.35})`);
  grad.addColorStop(1, `rgba(180, 245, 255, ${alpha})`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y - 6, r + 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Single Handheld Weapon attached cleanly to empty-handed hero's palm (handAnchor) with dynamic swing & rarity glow!
function drawHeldWeapon(ctx, P, sp, now, facingX, anchorX = P.x, anchorY = P.y, motion = {}) {
  const eqW = P.eq && (P.eq.weapon || P.eq.w);
  const wpnKey = getPlayerWeaponSprite(P, sp.id);
  const img = assets.getImage(wpnKey);
  if (!img) return;

  const prof = getBasicAttackProfile(sp.id);
  const group = prof.group || 'sword';
  const side = facingX < 0 ? -1 : 1;
  const { moving = false, lungeX = 0, lungeY = 0, extraLift = 0, extraRot = 0 } = motion;

  // Exact body cadence sync with assets.drawAnimatedEntity (natural stride, no paper-doll bounce!)
  let bobY = 0;
  let walkSwing = 0;
  if (P.khinhCongActive) {
    bobY = Math.sin(now * 4.4) * 2.6;
    walkSwing = -side * 0.28;
  } else if (P.med || P.absorbing) {
    bobY = -6 + Math.sin(now * 3.0) * 3.2;
  } else if (moving) {
    const wt = now * 8.5;
    bobY = -Math.abs(Math.sin(wt)) * 1.3;
    walkSwing = Math.sin(wt) * 0.08;
  } else {
    bobY = Math.sin(now * 2.8) * 0.8;
  }

  // Tight palm handAnchor attached directly to the character's hand (NO floating!)
  const attacking = P.animTimer > 0 && P.animDuration > 0 && P.animState === 'attack';
  const casting = P.animTimer > 0 && P.animDuration > 0 && P.animState === 'cast';
  const handSide = (group === 'fist' && attacking && (P.comboStep % 2 === 1)) ? -side : side;

  let hx = anchorX + lungeX + handSide * 11;
  let hy = anchorY + lungeY - extraLift + bobY + 4;
  let angle = side * 0.32 + walkSwing + extraRot;
  let scale = prof.weaponScale || 1.0;
  let flipSpriteX = side < 0;

  // 3-Phase Direct Hand-Held Weapon Animation:
  // Phase 1 (0.00->0.25): Wind-up | Phase 2 (0.25->0.68): Strike/Thrust/Raise | Phase 3 (0.68->1.00): Recovery
  if (attacking) {
    const prog = Math.max(0, Math.min(1, 1 - P.animTimer / P.animDuration));
    const aimA = P.atkAngle ?? P.face ?? 0;
    const baseAimRot = aimA + Math.PI / 2;
    const stepDir = P.comboStep === 1 ? -1 : 1;
    flipSpriteX = false;

    if (group === 'sword') {
      // Alternating horizontal/diagonal slash combo
      let rel = 0;
      let reach = 0;
      if (prog < 0.25) {
        const t = prog / 0.25;
        rel = -1.25 * stepDir * t;
        reach = -4 * t;
      } else if (prog < 0.68) {
        const t = (prog - 0.25) / 0.43;
        rel = (-1.25 + 2.65 * t) * stepDir;
        reach = Math.sin(t * Math.PI) * 11;
      } else {
        const t = (prog - 0.68) / 0.32;
        rel = 1.40 * stepDir * (1 - t);
        reach = 3 * (1 - t);
      }
      angle = baseAimRot + rel;
      hx += Math.cos(aimA) * reach;
      hy += Math.sin(aimA) * reach;
    } else if (group === 'blade') {
      // Heavy crescent cleave / overhead slam
      let rel = 0;
      let reach = 0;
      if (prog < 0.28) {
        const t = prog / 0.28;
        rel = -1.65 * stepDir * t;
        reach = -5 * t;
      } else if (prog < 0.68) {
        const t = (prog - 0.28) / 0.40;
        rel = (-1.65 + 3.25 * t) * stepDir;
        reach = Math.sin(t * Math.PI) * 13;
      } else {
        const t = (prog - 0.68) / 0.32;
        rel = 1.60 * stepDir * (1 - t);
        reach = 2 * (1 - t);
      }
      angle = baseAimRot + rel;
      hx += Math.cos(aimA) * reach;
      hy += Math.sin(aimA) * reach - (P.comboStep === 2 && prog > 0.2 && prog < 0.6 ? 6 : 0);
    } else if (group === 'spear') {
      // Decisive straight thrust from hand grip
      let thrust = 0;
      if (prog < 0.22) thrust = -7 * (prog / 0.22);
      else if (prog < 0.62) thrust = -7 + 25 * ((prog - 0.22) / 0.40);
      else thrust = 18 * (1 - (prog - 0.62) / 0.38);
      angle = baseAimRot + (P.comboStep === 1 ? -0.10 : P.comboStep === 2 ? 0.0 : 0.10);
      hx += Math.cos(aimA) * thrust;
      hy += Math.sin(aimA) * thrust;
    } else if (group === 'fist') {
      // Left/Right alternating punch / palm thrust
      let punch = 0;
      if (prog < 0.20) punch = -4 * (prog / 0.20);
      else if (prog < 0.60) punch = -4 + 20 * ((prog - 0.20) / 0.40);
      else punch = 16 * (1 - (prog - 0.60) / 0.40);
      angle = baseAimRot + (P.comboStep % 2 === 1 ? -0.25 : 0.25);
      hx += Math.cos(aimA) * punch;
      hy += Math.sin(aimA) * punch;
    } else if (group === 'bow_dart') {
      // Draw/cock -> snap release -> recovery
      let recoil = 0;
      if (prog < 0.26) recoil = -5 * (prog / 0.26);
      else if (prog < 0.65) recoil = 9 * Math.sin(((prog - 0.26) / 0.39) * Math.PI);
      else recoil = 0;
      angle = baseAimRot + (prog < 0.26 ? -0.35 * side : prog < 0.65 ? 0.25 * side : 0);
      hx += Math.cos(aimA) * recoil;
      hy += Math.sin(aimA) * recoil;
    } else if (group === 'fan_music') {
      // Graceful fan sweep / lute strum arc
      let rel = 0;
      if (prog < 0.25) rel = -1.05 * stepDir * (prog / 0.25);
      else if (prog < 0.70) rel = (-1.05 + 2.20 * ((prog - 0.25) / 0.45)) * stepDir;
      else rel = 1.15 * stepDir * (1 - (prog - 0.70) / 0.30);
      angle = baseAimRot + rel;
      hx += Math.cos(aimA) * Math.sin(prog * Math.PI) * 9;
      hy += Math.sin(aimA) * Math.sin(prog * Math.PI) * 9;
    } else {
      // staff_orb: Raise implement -> channel forward toward aim -> lower back to hand
      let thrust = 0;
      let lift = 0;
      if (prog < 0.25) {
        const t = prog / 0.25;
        lift = 7 * t;
        thrust = -3 * t;
      } else if (prog < 0.68) {
        const t = (prog - 0.25) / 0.43;
        lift = 7 * (1 - t * 0.5);
        thrust = -3 + 15 * t;
      } else {
        const t = (prog - 0.68) / 0.32;
        lift = 3.5 * (1 - t);
        thrust = 12 * (1 - t);
      }
      angle = baseAimRot - 0.18 * side * (1 - prog);
      hx += Math.cos(aimA) * thrust;
      hy += Math.sin(aimA) * thrust - lift;
    }
  } else if (casting) {
    const prog = Math.max(0, Math.min(1, 1 - P.animTimer / P.animDuration));
    const aimA = P.atkAngle ?? P.face ?? 0;
    const lift = Math.sin(prog * Math.PI);
    flipSpriteX = false;
    if (P.activeSkillIdx === 2) {
      hy -= 12 * lift;
      angle = side * 0.08;
      scale *= 1.08;
    } else {
      angle = aimA + Math.PI / 2 + (prog - 0.45) * 1.1 * side;
      hx += Math.cos(aimA) * lift * 10;
      hy += Math.sin(aimA) * lift * 10 - 5 * lift;
    }
  } else if (P.med || P.absorbing) {
    // Resting securely across player's lap/hand (NO floating detached weapon!)
    hx = anchorX + side * 9;
    hy = anchorY + bobY + 8;
    angle = side * 0.62;
  }

  // v11: 5-Tier Weapon Enhancement Aura (+1..+3, +4..+6, +7..+9, +10..+12, +13..+15)!
  const enh = eqW ? (eqW.enh || 0) : 0;
  const aura = getWeaponAuraProfile(enh);
  const swinging = P.animTimer > 0 && P.animDuration > 0;
  const glowColor = aura.color1 || (P.buff > 0 ? '#ff6d00' : eqW ? ITEM_COLORS[eqW.t] : sp.c);
  const glowBlur = aura.tier > 0
    ? (aura.blur * (swinging && aura.tier >= 3 ? 1.45 : 1.0))
    : (P.buff > 0 ? 16 : eqW ? 6 + eqW.t * 3 : 4);

  const drawW = 36 * scale;
  const drawH = 54 * scale;

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);

  // Back aura layers behind weapon blade
  if (aura.tier >= 3) {
    // +7..+15: Radiant slash arc / pulsing halo behind blade
    ctx.save();
    if (swinging) {
      ctx.strokeStyle = aura.tier >= 5 ? '#ffd740' : aura.color1;
      ctx.globalAlpha = aura.tier >= 5 ? 0.85 : 0.65;
      ctx.lineWidth = aura.tier >= 5 ? 9 : aura.tier >= 4 ? 7 : 5;
      ctx.beginPath();
      ctx.arc(0, -drawH * 0.34, drawH * 0.52, -Math.PI * 0.75, -Math.PI * 0.15);
      ctx.stroke();
    }
    if (aura.tier >= 5) {
      // +13..+15: Thần Quang Ngũ Sắc rotating halo ring + flashing rays
      const pulse = 1 + Math.sin(now * 9) * 0.12;
      ctx.save();
      ctx.translate(0, -drawH * 0.36);
      ctx.rotate(now * 3.8);
      ctx.strokeStyle = '#ffd740';
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 22 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // Flashing divine energy rays
      const rayCols = ['#ff1744', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb'];
      for (let r = 0; r < 5; r++) {
        const ra = now * 5.2 + (r / 5) * Math.PI * 2;
        const rl = 18 + Math.sin(now * 14 + r * 1.7) * 7;
        ctx.strokeStyle = rayCols[r];
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ra) * 6, Math.sin(ra) * 6);
        ctx.lineTo(Math.cos(ra) * rl, Math.sin(ra) * rl);
        ctx.stroke();
      }
      ctx.restore();
    } else if (aura.tier === 4) {
      // +10..+12: Blazing orange flame + electric arcs coiling around blade
      ctx.strokeStyle = '#40c4ff';
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let k = 0; k <= 6; k++) {
        const py = -drawH * 0.08 - (k / 6) * drawH * 0.68;
        const px = Math.sin(now * 16 + k * 2.1) * 11;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw the weapon sprite anchored directly at the palm grip (gripY) with smooth Left/Right flip (ZERO shadowBlur!)
  const gripOffY = -drawH * (prof.gripY || 0.80);
  ctx.save();
  if (flipSpriteX) ctx.scale(-1, 1);
  ctx.drawImage(img, -drawW / 2, gripOffY, drawW, drawH);
  if (aura.tier >= 3) {
    ctx.globalAlpha = aura.tier >= 5 ? 0.45 : 0.28;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(img, -drawW / 2, gripOffY, drawW, drawH);
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Orbiting glowing energy motes around blade for +4..+15
  if (aura.tier >= 2) {
    const moteCount = aura.tier >= 5 ? 8 : aura.tier === 4 ? 6 : aura.tier === 3 ? 4 : 3;
    const pal = aura.tier >= 5
      ? ['#ff1744', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb']
      : [aura.color1, aura.color2 || aura.color1];
    for (let i = 0; i < moteCount; i++) {
      const a = now * (3.2 + aura.tier * 0.9) + (i / moteCount) * Math.PI * 2;
      const rx = 11 + aura.tier * 2;
      const ry = 22 + aura.tier * 2;
      ctx.fillStyle = pal[i % pal.length];
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rx, -drawH * 0.36 + Math.sin(a) * ry, aura.tier >= 4 ? 2.6 : 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function traceOrganicPath(ctx, pts, scale = 1, cx = 0, cy = 0) {
  const n = pts.length;
  if (!n) return;
  const getPt = (idx) => {
    const p = pts[(idx + n) % n];
    return { x: cx + (p.x - cx) * scale, y: cy + (p.y - cy) * scale };
  };
  const p0 = getPt(0);
  const pLast = getPt(n - 1);
  ctx.beginPath();
  ctx.moveTo((pLast.x + p0.x) * 0.5, (pLast.y + p0.y) * 0.5);
  for (let i = 0; i < n; i++) {
    const curr = getPt(i);
    const next = getPt(i + 1);
    ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
  }
  ctx.closePath();
}

function drawNaturalWater(ctx, w, now, lowDetail = false) {
  const { cx, cy, rx, ry, pts, kind } = w;
  ctx.save();
  traceOrganicPath(ctx, pts, 1.07, cx, cy);
  ctx.fillStyle = kind === 'lava' ? 'rgba(65, 22, 16, 0.65)' : kind === 'ice' ? 'rgba(170, 220, 245, 0.45)' : 'rgba(68, 76, 48, 0.36)';
  ctx.fill();

  traceOrganicPath(ctx, pts, 1.01, cx, cy);
  ctx.fillStyle = w.shallowColor || '#5cd3d6';
  ctx.fill();

  traceOrganicPath(ctx, pts, 0.93, cx, cy);
  const grad = ctx.createRadialGradient(cx - rx * 0.12, cy - ry * 0.12, rx * 0.1, cx, cy, Math.max(rx, ry));
  grad.addColorStop(0, w.deepColor || '#135b7a');
  grad.addColorStop(0.65, w.color || '#2498ba');
  grad.addColorStop(1, w.shallowColor || '#5cd3d6');
  ctx.fillStyle = grad;
  ctx.fill();

  if (!lowDetail) {
    const foamPulse = 0.96 + Math.sin(now * 2.2 + w.seed) * 0.015;
    traceOrganicPath(ctx, pts, foamPulse, cx, cy);
    ctx.strokeStyle = kind === 'lava' ? 'rgba(255, 215, 110, 0.45)' : 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([14, 18]);
    ctx.lineDashOffset = -now * 10;
    ctx.stroke();
    ctx.setLineDash([]);

    traceOrganicPath(ctx, pts, 0.9, cx, cy);
    ctx.clip();
    ctx.strokeStyle = kind === 'lava' ? 'rgba(255, 235, 130, 0.38)' : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    for (let row = -ry + 28; row < ry - 20; row += 34) {
      const shift = ((now * 16 + row * 1.7) % 120) - 60;
      ctx.beginPath();
      for (let x = cx - rx; x <= cx + rx; x += 24) {
        const wy = cy + row + Math.sin(now * 2.6 + x * 0.035 + row) * 3.5;
        if (x === cx - rx) ctx.moveTo(x + shift * 0.3, wy);
        else ctx.lineTo(x + shift * 0.3, wy);
      }
      ctx.stroke();
    }
    for (let s = 0; s < 10; s++) {
      const twinkle = Math.sin(now * 3.8 + s * 2.1 + w.seed);
      if (twinkle < 0.35) continue;
      const sx = cx + Math.sin(s * 7.3 + w.seed) * rx * 0.65;
      const sy = cy + Math.cos(s * 5.1 + w.seed) * ry * 0.58;
      ctx.fillStyle = `rgba(255, 255, 240, ${(twinkle - 0.35) * 0.9})`;
      ctx.fillRect(sx - 2, sy - 1, 5, 2);
    }
  }
  ctx.restore();

  if (w.label && !lowDetail) {
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeText(w.label, cx, cy + 5);
    ctx.fillText(w.label, cx, cy + 5);
  }
}

function drawWeatherParticles(ctx, region, VW, VH, now, syncedWeather = null) {
  const mode = (syncedWeather && syncedWeather.particleMode) || (region && region.weather) || null;
  if (!mode) return;
  const count = mode === 'rain' || mode === 'storm' ? 44 : mode === 'snow' || mode === 'sand' ? 28 : mode === 'spirit_surge' ? 24 : 16;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const seed = i * 97.3;
    const speedX = mode === 'storm' ? -145 : mode === 'rain' ? -45 : mode === 'sand' ? 95 : mode === 'snow' ? 26 : 18;
    const speedY = mode === 'storm' ? 420 : mode === 'rain' ? 320 : mode === 'ember' || mode === 'spirit_surge' ? -38 : mode === 'snow' ? 42 : mode === 'petal' ? 24 : 12;
    let x = ((seed * 13.7 + now * speedX) % (VW + 60));
    if (x < -30) x += VW + 60;
    let y = ((seed * 23.1 + now * speedY) % (VH + 60));
    if (y < -30) y += VH + 60;

    if (mode === 'rain' || mode === 'storm') {
      ctx.strokeStyle = mode === 'storm' ? 'rgba(186, 224, 255, 0.52)' : 'rgba(165, 215, 250, 0.44)';
      ctx.lineWidth = mode === 'storm' ? 1.5 : 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (mode === 'storm' ? -7 : -3), y + (mode === 'storm' ? 18 : 13));
      ctx.stroke();
    } else if (mode === 'spirit_surge') {
      ctx.fillStyle = `rgba(128, 255, 234, ${(0.36 + 0.44 * Math.abs(Math.sin(now * 3.1 + i))).toFixed(2)})`;
      ctx.beginPath(); ctx.arc(x, y, 2.6 + (i % 2), 0, Math.PI * 2); ctx.fill();
    } else if (mode === 'firefly') {
      ctx.fillStyle = `rgba(220, 255, 130, ${0.28 + 0.48 * Math.abs(Math.sin(now * 2.5 + i))})`;
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (mode === 'mist') {
      ctx.fillStyle = 'rgba(210, 224, 238, 0.11)';
      ctx.beginPath(); ctx.arc(x, y, 30 + (i % 3) * 14, 0, Math.PI * 2); ctx.fill();
    } else if (mode === 'petal') {
      ctx.fillStyle = 'rgba(255, 182, 193, 0.65)';
      ctx.fillRect(x, y, 5, 3);
    } else if (mode === 'sand') {
      ctx.fillStyle = 'rgba(255, 224, 150, 0.35)';
      ctx.fillRect(x, y, 10, 2);
    } else if (mode === 'ember') {
      ctx.fillStyle = 'rgba(255, 112, 67, 0.72)';
      ctx.beginPath(); ctx.arc(x, y, 2.3, 0, Math.PI * 2); ctx.fill();
    } else if (mode === 'snow') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (mode === 'spark' || mode === 'divine') {
      ctx.fillStyle = mode === 'divine' ? 'rgba(224, 170, 255, 0.55)' : 'rgba(128, 222, 234, 0.5)';
      ctx.fillRect(x, y, 3, 3);
    }
  }
  if (mode === 'storm' && Math.sin(now * 2.3) > 0.975) {
    ctx.fillStyle = 'rgba(210, 235, 255, 0.14)';
    ctx.fillRect(0, 0, VW, VH);
  }
  ctx.restore();
}

export function computeNameplateZoomScale(zoom = 1.0) {
  const z = Number.isFinite(Number(zoom)) && Number(zoom) > 0.1 ? Number(zoom) : 1.0;
  return Math.max(0.52, Math.min(1.0, 1 / z));
}

function drawLabelsAntiOverlap(ctx, labels, cameraZoom = 1.0) {
  if (!labels.length) return;
  labels.sort((a, b) => a.y - b.y);
  const placed = [];
  const nameScale = computeNameplateZoomScale(cameraZoom);
  const gapY = Math.max(11, 17 * nameScale);
  const gapX = Math.max(66, 120 * nameScale);

  for (const lb of labels) {
    let ly = lb.y;
    for (let guard = 0; guard < 6; guard++) {
      const hit = placed.find((p) => Math.abs(p.x - lb.x) < gapX && Math.abs(p.y - ly) < gapY);
      if (!hit) break;
      ly = hit.y - (gapY + 1);
    }
    placed.push({ x: lb.x, y: ly });

    ctx.save();
    ctx.translate(lb.x, ly);
    if (nameScale !== 1.0) ctx.scale(nameScale, nameScale);

    ctx.font = lb.isBoss ? '800 12px system-ui, sans-serif' : '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const tw = Math.ceil(ctx.measureText(lb.text).width);
    const pillW = tw + 10;
    const pillH = lb.isBoss ? 17 : 15;
    ctx.fillStyle = lb.isBoss ? 'rgba(34, 12, 18, 0.78)' : 'rgba(14, 11, 9, 0.66)';
    ctx.beginPath();
    ctx.roundRect(-pillW / 2, -pillH + 3, pillW, pillH, 4);
    ctx.fill();
    if (lb.isBoss) {
      ctx.strokeStyle = 'rgba(217, 176, 97, 0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.strokeText(lb.text, 0, 0);
    ctx.fillStyle = lb.color;
    ctx.fillText(lb.text, 0, 0);

    if (lb.hpRatio != null) {
      const bw = lb.isBoss ? 64 : 42;
      ctx.fillStyle = 'rgba(10, 8, 6, 0.84)';
      ctx.fillRect(-bw / 2 - 1, 4, bw + 2, 6);
      ctx.fillStyle = lb.isBoss ? '#ff4081' : lb.isComp ? '#69f0ae' : '#ef5350';
      ctx.fillRect(-bw / 2, 5, bw * Math.max(0, Math.min(1, lb.hpRatio)), 4);
      ctx.strokeStyle = 'rgba(217, 176, 97, 0.5)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-bw / 2 - 1, 4, bw + 2, 6);
    }
    ctx.restore();
  }
}


function drawSkillTelegraph(ctx, G, now) {
  const { P, sp, aimState } = G;
  if (!P || !sp || !aimState || !aimState.active) return;
  const sk = aimState.skillIdx >= 0 ? getEquippedSkill(P, sp, aimState.skillIdx) : null;
  const range = sk ? (sk.range || sk.r || 240) : (sp.basicRange || 140);
  const aimType = sk ? (sk.aimType || 'line') : (sp.basicAimType || 'line');
  const mech = sk ? (sk.mechanic || '') : '';
  const aoeRad = sk ? (sk.aoeRadius || sk.r || 120) : 60;
  const cancelled = !!aimState.cancelled;

  const strokeCol = cancelled ? 'rgba(255, 82, 82, 0.92)' : 'rgba(105, 240, 174, 0.90)';
  const fillCol = cancelled ? 'rgba(255, 82, 82, 0.22)' : 'rgba(105, 240, 174, 0.16)';

  ctx.save();
  const a = aimState.angle ?? P.face;
  const tx = aimState.targetX ?? (P.x + Math.cos(a) * range * 0.7);
  const ty = aimState.targetY ?? (P.y + Math.sin(a) * range * 0.7);
  const isSelfOnly = aimType === 'self_aoe' || mech === 'stealth_empower' || mech === 'aa_steroid';

  if (aimType === 'line' || mech === 'line_pierce' || mech === 'beam_channel' || mech === 'hook_pull' || mech === 'boomerang') {
    const w = (sk && sk.width) || sp.basicWidth || 44;
    ctx.save();
    ctx.translate(P.x, P.y);
    ctx.rotate(a);
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(0, -w / 2, Math.max(10, range - 18), w);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(range, 0);
    ctx.lineTo(range - 22, -w * 0.65);
    ctx.lineTo(range - 22, w * 0.65);
    ctx.closePath();
    ctx.fillStyle = strokeCol;
    ctx.fill();
    ctx.restore();
  } else if (aimType === 'cone' || mech === 'cone_slash' || mech === 'volley_fan') {
    const coneDeg = (sk && sk.coneDeg) || 95;
    const spread = (coneDeg * Math.PI / 180) * 0.5;
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(P.x, P.y);
    ctx.arc(P.x, P.y, range, a - spread, a + spread);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (aimType === 'wall' || mech === 'wall_barrier') {
    const dx = tx - P.x, dy = ty - P.y;
    const d = Math.hypot(dx, dy);
    const wx = d > range ? P.x + (dx / d) * range : tx;
    const wy = d > range ? P.y + (dy / d) * range : ty;
    const wLen = (sk && sk.wallWidth) || 220;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.4;
    ctx.fillRect(-wLen / 2, -13, wLen, 26);
    ctx.strokeRect(-wLen / 2, -13, wLen, 26);
    ctx.restore();
  } else if (aimType === 'blink' || mech === 'blink_backstab') {
    const dist = Math.min(range, Math.hypot(tx - P.x, ty - P.y) || range * 0.75);
    const ex = P.x + Math.cos(a) * dist;
    const ey = P.y + Math.sin(a) * dist;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(P.x, P.y); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = fillCol;
    ctx.beginPath(); ctx.arc(ex, ey, 22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (aimType === 'circle' || mech === 'ground_zone' || mech === 'summon_or_trap') {
    const dx = tx - P.x, dy = ty - P.y;
    const d = Math.hypot(dx, dy);
    const cx = d > range ? P.x + (dx / d) * range : tx;
    const cy = d > range ? P.y + (dy / d) * range : ty;
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, aoeRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy); ctx.lineTo(cx + 8, cy);
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx, cy + 8);
    ctx.stroke();
  } else if (isSelfOnly) {
    // Tight subtle aura around caster (never giant circle!)
    ctx.fillStyle = fillCol;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(P.x, P.y, Math.min(130, aoeRad), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Clean telegraph label ABOVE overhead nameplate (P.y - 88, NEVER overlaps P.y - 52, ZERO "· Hình quạt 90°" or "Tầm xxxpx"!)
  if (sk) {
    const txt = cancelled ? '✕ Thả để hủy chiêu' : sk.n;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 3;
    ctx.strokeText(txt, P.x, P.y - 88);
    ctx.fillStyle = cancelled ? '#ff8a80' : '#ffe082';
    ctx.fillText(txt, P.x, P.y - 88);
  }
  ctx.restore();
}

function drawPCReticle(ctx, G) {
  if (G.controlMode !== 'pc' || G.pause || G.D || !G.mouseWorld || !G.mouseWorld.valid) return;
  const { x, y } = G.mouseWorld;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const z = Math.max(0.10, G.cam.zoom || 1);
  const r = 11 / z;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 224, 130, 0.9)';
  ctx.lineWidth = 1.6 / z;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - r * 1.45, y); ctx.lineTo(x - r * 0.55, y);
  ctx.moveTo(x + r * 0.55, y); ctx.lineTo(x + r * 1.45, y);
  ctx.moveTo(x, y - r * 1.45); ctx.lineTo(x, y - r * 0.55);
  ctx.moveTo(x, y + r * 0.55); ctx.lineTo(x, y + r * 1.45);
  ctx.stroke();
  ctx.fillStyle = '#ff5252';
  ctx.beginPath();
  ctx.arc(x, y, 2 / z, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function renderWorld(ctx, G, VW, VH, now) {
  const { P, sp, cam, dungeon: dg } = G;
  ctx.fillStyle = dg ? dg.bg : '#0a0814';
  ctx.fillRect(0, 0, VW, VH);
  if (!P) return;

  const zoom = Math.max(0.10, cam.zoom || 1);
  const panoramic = zoom < 0.42; // Fast panoramic LOD when zoomed far out (up to 10x out = 0.10x!)

  // Camera shake offset on heavy hammer/ultimate impacts
  const shakeAmt = (G.shake || 0) > 0 ? G.shake * 14 : 0;
  const shakeX = shakeAmt ? (Math.random() - 0.5) * shakeAmt : 0;
  const shakeY = shakeAmt ? (Math.random() - 0.5) * shakeAmt : 0;

  const camCX = Math.floor(cam.cx || P.x);
  const camCY = Math.floor(cam.cy || P.y);
  const halfW = VW / (2 * zoom) + 180;
  const halfH = VH / (2 * zoom) + 180;
  const vLeft = camCX - halfW;
  const vRight = camCX + halfW;
  const vTop = camCY - halfH;
  const vBottom = camCY + halfH;

  ctx.save();
  ctx.translate(Math.floor(VW / 2 + shakeX), Math.floor(VH / 2 + shakeY));
  ctx.scale(zoom, zoom);
  ctx.translate(-camCX, -camCY);

  const renderQueue = [];
  const labels = [];

  if (G.inSect) {
    renderSectWorld(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels);
  } else if (G.inHomestead) {
    renderHomesteadWorld(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels);
  } else   if (G.inCelestialRealm) {
    renderCelestialRealm(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue, labels, drawHighRealmAura);
  } else if (!dg) {
    // 1. Terrain: Seamless 512x512 Chunk Cache at normal/close zoom, Fast Panoramic LOD at ultra-wide zoom!
    if (!panoramic) {
      const cMinX = Math.max(0, Math.floor(vLeft / CHUNK_SIZE));
      const cMaxX = Math.floor(vRight / CHUNK_SIZE);
      const cMinY = Math.max(0, Math.floor(vTop / CHUNK_SIZE));
      const cMaxY = Math.floor(vBottom / CHUNK_SIZE);
      ctx.imageSmoothingEnabled = false;
      for (let cy = cMinY; cy <= cMaxY; cy++) {
        for (let cx = cMinX; cx <= cMaxX; cx++) {
          ctx.drawImage(getChunk(cx, cy), cx * CHUNK_SIZE, cy * CHUNK_SIZE);
        }
      }
      ctx.imageSmoothingEnabled = true;
    } else {
      // Ultra-fast panoramic overview for 10x zoom-out (60 FPS guaranteed!)
      for (const r of REGIONS) {
        if (r.x + r.w < vLeft || r.x > vRight || r.y + r.h < vTop || r.y > vBottom) continue;
        ctx.fillStyle = r.bg;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.fillStyle = r.accent;
        ctx.fillRect(r.cityRect.x, r.cityRect.y, r.cityRect.w, r.cityRect.h);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const rd of ROADS) {
        ctx.strokeStyle = rd.c || rd.color || '#b8a98a';
        ctx.lineWidth = 60;
        ctx.beginPath();
        if (rd.points && rd.points.length >= 2) {
          for (let i = 0; i < rd.points.length; i += 2) {
            if (i === 0) ctx.moveTo(rd.points[i].x, rd.points[i].y);
            else ctx.lineTo(rd.points[i].x, rd.points[i].y);
          }
        } else {
          ctx.moveTo(rd.x1, rd.y1); ctx.lineTo(rd.x2, rd.y2);
        }
        ctx.stroke();
      }
    }

    // Region overlays (city labels, Teleport Arrays, City Spirit Veins)
    for (const r of REGIONS) {
      if (r.x + r.w < vLeft || r.x > vRight || r.y + r.h < vTop || r.y > vBottom) continue;
      const c = r.cityRect;
      ctx.strokeStyle = r.id === 0 ? 'rgba(215, 204, 200, 0.7)' : 'rgba(255, 224, 130, 0.5)';
      ctx.lineWidth = panoramic ? 12 : 3;
      ctx.strokeRect(c.x, c.y, c.w, c.h);

      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = panoramic ? '800 110px system-ui, sans-serif' : '700 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = panoramic ? 16 : 3;
      const titleY = panoramic ? r.y + 240 : c.y + 24;
      const titleX = panoramic ? r.x + r.w / 2 : c.x + c.w / 2;
      const titleTxt = panoramic ? `${r.name} (${r.city})` : `${r.city} (Khu an toàn)`;
      ctx.strokeText(titleTxt, titleX, titleY);
      ctx.fillText(titleTxt, titleX, titleY);

      if (!panoramic) {
        const tp = r.tp;
        if (tp.x > vLeft - 100 && tp.x < vRight + 100 && tp.y > vTop - 100 && tp.y < vBottom + 100) {
          ctx.save();
          ctx.translate(tp.x, tp.y);
          ctx.rotate(now * 0.45);
          assets.drawSprite(ctx, 'array_teleport', 0, 0, 108, 108, false, () => {
            ctx.strokeStyle = '#4dd0e1'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, 42, 0, Math.PI * 2); ctx.stroke();
          });
          ctx.restore();
          ctx.save();
          ctx.font = '700 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          const tpLbl = '[E] Truyền Tống Trận';
          const tptw = Math.ceil(ctx.measureText(tpLbl).width);
          ctx.fillStyle = 'rgba(12, 18, 24, 0.80)';
          ctx.beginPath(); ctx.roundRect(tp.x - tptw / 2 - 6, tp.y + 52, tptw + 12, 16, 4); ctx.fill();
          ctx.fillStyle = '#80deea';
          ctx.fillText(tpLbl, tp.x, tp.y + 64);
          ctx.restore();
        }

        const cv = r.cityVein;
        if (cv && !cv.hidden && cv.x > vLeft - 140 && cv.x < vRight + 140 && cv.y > vTop - 140 && cv.y < vBottom + 140) {
          if (r.id === 0) {
            // Lot 1A — Thiên Thành Spirit Vein Lotus Fountain (`tt_spirit_vein_fountain`) grounded & Y-Sorted!
            const cvSc = Number.isFinite(cv.scale) && cv.scale > 0 ? cv.scale : 1;
            const fw = Math.round(162 * cvSc);
            const fh = Math.round(162 * cvSc);
            const cvLayer = cv.renderLayer === 'ground' ? 'ground' : 'ysort';
            const cvFootY = cv.y + 42 + (Number(cv.footOffsetY) || 0);
            renderQueue.push({
              y: cvLayer === 'ground' ? (-1e8 + cv.y * 0.0001) : cvFootY,
              draw: () => {
                ctx.save();
                const auraR = 92 * cvSc + Math.sin(now * 2.2) * 5;
                const ag = ctx.createRadialGradient(cv.x, cv.y - 12, 16, cv.x, cv.y - 12, auraR);
                ag.addColorStop(0, 'rgba(100, 240, 255, 0.28)');
                ag.addColorStop(1, 'rgba(100, 240, 255, 0)');
                ctx.fillStyle = ag;
                ctx.beginPath();
                ctx.arc(cv.x, cv.y - 12, auraR, 0, Math.PI * 2);
                ctx.fill();
                const fImg = assets.getImage('tt_spirit_vein_fountain');
                if (fImg) {
                  drawGroundedTransformedSprite(ctx, fImg, cv.x, cv.y + 42, fw, fh, {
                    rotation: cv.rotation || 0,
                    flipX: Boolean(cv.flipX),
                    flipY: Boolean(cv.flipY),
                  });
                } else {
                  assets.drawSprite(ctx, 'vein_city', cv.x, cv.y, Math.round(132 * cvSc), Math.round(132 * cvSc), Boolean(cv.flipX));
                }
                ctx.font = '700 11px system-ui, sans-serif';
                ctx.textAlign = 'center';
                const cvLbl = 'Địa Mạch Thành (+50% TV)';
                const cvtw = Math.ceil(ctx.measureText(cvLbl).width);
                ctx.fillStyle = 'rgba(12, 18, 24, 0.80)';
                ctx.beginPath(); ctx.roundRect(cv.x - cvtw / 2 - 6, cv.y + 56, cvtw + 12, 16, 4); ctx.fill();
                ctx.fillStyle = '#e0f7fa';
                ctx.fillText(cvLbl, cv.x, cv.y + 68);
                ctx.restore();
              },
            });
          } else {
            assets.drawSprite(ctx, 'vein_city', cv.x, cv.y, 132, 132, false, () => {
              ctx.fillStyle = 'rgba(80,220,255,0.22)'; ctx.strokeStyle = 'rgba(120,240,255,0.75)'; ctx.lineWidth = 2;
              ctx.beginPath(); ctx.arc(cv.x, cv.y, cv.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            });
            ctx.save();
            ctx.font = '700 11px system-ui, sans-serif';
            ctx.textAlign = 'center';
            const cvLbl = 'Địa Mạch Thành (+50% TV)';
            const cvtw = Math.ceil(ctx.measureText(cvLbl).width);
            ctx.fillStyle = 'rgba(12, 18, 24, 0.80)';
            ctx.beginPath(); ctx.roundRect(cv.x - cvtw / 2 - 6, cv.y + 56, cvtw + 12, 16, 4); ctx.fill();
            ctx.fillStyle = '#e0f7fa';
            ctx.fillText(cvLbl, cv.x, cv.y + 68);
            ctx.restore();
          }
        }

        if (r.id === 3 && Math.sin(now * 1.9) > 0.96) {
          ctx.fillStyle = 'rgba(180,225,255,0.16)';
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }
      }
    }

    // 2. Animated Coastal Surf Foam & Ocean Sunlight Sparkles (100% synced via global ocean wave/tide cycle!)
    if (!panoramic) {
      ctx.save();
      const oceanCycle = getSyncedOceanCycle();
      const syncWaveT = oceanCycle.waveTimeSec;
      const foamPulse = Math.sin(syncWaveT * 2.4);
      const tideShift = oceanCycle.tidePhase * 6;
      ctx.strokeStyle = `rgba(230, 252, 255, ${(0.34 + 0.14 * foamPulse).toFixed(2)})`;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      for (const r of REGIONS) {
        if (r.x + r.w + 300 < vLeft || r.x - 300 > vRight || r.y + r.h + 300 < vTop || r.y - 300 > vBottom) continue;
        const poly = r.landPoly;
        if (!poly || poly.length < 3) continue;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          if (Math.max(a[0], b[0]) < vLeft - 140 || Math.min(a[0], b[0]) > vRight + 140 ||
              Math.max(a[1], b[1]) < vTop - 140 || Math.min(a[1], b[1]) > vBottom + 140) continue;
          const shift = Math.sin(syncWaveT * 2.2 + i * 0.9) * 8 + tideShift;
          ctx.beginPath();
          ctx.moveTo(a[0] + shift * 0.35, a[1] + shift * 0.35);
          ctx.lineTo(b[0] + shift * 0.35, b[1] + shift * 0.35);
          ctx.stroke();
        }
      }
      ctx.restore();
      // Layer 2: Enhanced Coastal Surf Foam, Ocean Specular Glints & Giant Drifting Cloud Shadows
      drawCoastalSurfAndCloudShadows(ctx, vLeft, vRight, vTop, vBottom, now, G.controlMode === 'mobile');
      // Layer 3: Ground-hugging Paradise Decals (Petals, Wildflowers, Shells) & Tactile Footsteps
      drawGroundDecalsAndFootprints(ctx, G, vLeft, vRight, vTop, vBottom, now);
    }

    // 4. Natural 4-Layer Organic Lakes, Animated River Currents/Fish, Waterfalls & Angle-Matched Bridges
    for (const w of WATERS) {
      if (w.x + w.w < vLeft || w.x > vRight || w.y + w.h < vTop || w.y > vBottom) continue;
      drawNaturalWater(ctx, w, now, panoramic);
    }

    if (!panoramic) {
      const bridgeLanternAlpha = getWorldClockInfo(G.worldClock).lanternAlpha || 0;
      renderContinuousWaterSystems(
        ctx,
        { rivers: RIVERS, waterfalls: [], mountainRanges: MOUNTAIN_RANGES },
        vLeft, vRight, vTop, vBottom, now
      );
      for (let bi = 0; bi < (RIVER_BRIDGES || []).length; bi++) {
        const br = RIVER_BRIDGES[bi];
        if (!br || br.hidden) continue;
        if (br.x + br.length < vLeft - 80 || br.x - br.length > vRight + 80 ||
            br.y + br.length < vTop - 80 || br.y - br.length > vBottom + 80) continue;
        drawDetailedRiverBridge(ctx, br, now, bridgeLanternAlpha);
      }

      // On-water decorations strictly grounded on water plane (ZERO vertical floating/bobbing!)
      for (const d of (G.groundDetails || [])) {
        if (!d || d.hidden || !d.onWater || d.x < vLeft - 80 || d.x > vRight + 80 || d.y < vTop - 80 || d.y > vBottom + 80) continue;
        const dImg = assets.getImage(d.sprite);
        if (dImg) {
          drawGroundedTransformedSprite(ctx, dImg, d.x, d.y + (d.drawH || 48) * 0.5, d.drawW, d.drawH, {
            rotation: d.rotation || 0,
            flipX: Boolean(d.flipX),
            flipY: Boolean(d.flipY),
          });
        } else {
          assets.drawSprite(ctx, d.sprite, d.x, d.y, d.drawW, d.drawH, d.flipX);
        }
      }

      // Wild Spirit Veins
      for (const v of (G.wildVeins || [])) {
        if (v.x < vLeft - 140 || v.x > vRight + 140 || v.y < vTop - 140 || v.y > vBottom + 140) continue;
        if (v.owner === 'player') {
          ctx.fillStyle = 'rgba(255, 224, 102, 0.14)';
          ctx.fillRect(v.x - 42, v.y - 300, 84, 300);
        }
        assets.drawSprite(ctx, 'vein_wild', v.x, v.y, v.r * 2.1, v.r * 2.1, false, () => {
          ctx.strokeStyle = v.owner === 'player' ? '#69f0ae' : '#ffd54a'; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(v.x, v.y, v.r, 0, Math.PI * 2); ctx.stroke();
        });
        if (v.captureProg > 0 && v.owner !== 'player') {
          ctx.strokeStyle = v.state === 'contested' ? '#ff5252' : '#ffd54a';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(v.x, v.y, v.r + 6, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * v.captureProg) / WILD_CAPTURE_TIME);
          ctx.stroke();
        }
        for (let s = 0; s < WILD_MAX_SLOTS; s++) {
          const a = (s / WILD_MAX_SLOTS) * Math.PI * 2 - Math.PI / 2;
          ctx.fillStyle = s < v.occupants ? '#69f0ae' : 'rgba(255,255,255,0.28)';
          ctx.beginPath(); ctx.arc(v.x + Math.cos(a) * (v.r - 12), v.y + Math.sin(a) * (v.r - 12), 6, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = v.owner === 'player' ? '#69f0ae' : '#ffe082';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const label = v.owner === 'player'
          ? `Địa Mạch Hoang Dã (+200% TV · ${v.occupants}/${WILD_MAX_SLOTS})`
          : v.state === 'contested'
            ? `⚠ Đang giao tranh (${v.captureProg.toFixed(0)}/${WILD_CAPTURE_TIME}s)`
            : `Địa Mạch Hoang Dã (${v.captureProg.toFixed(0)}/${WILD_CAPTURE_TIME}s)`;
        ctx.fillText(label, v.x, v.y - v.r - 12);
      }

      // Thiên Thành Walls
      ctx.fillStyle = '#c8bfb5';
      ctx.strokeStyle = '#5d4037';
      ctx.lineWidth = 2;
      for (const w of CITY_WALLS) {
        if (w.x + w.w < vLeft || w.x > vRight || w.y + w.h < vTop || w.y > vBottom) continue;
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeRect(w.x, w.y, w.w, w.h);
      }

      // 3 Ancient Thunder Pillars in Lôi Vực
      const litSet = new Set(G.thunderPillarsLit || []);
      for (const pil of THUNDER_PILLARS) {
        if (pil.x < vLeft - 80 || pil.x > vRight + 80 || pil.y < vTop - 80 || pil.y > vBottom + 80) continue;
        const lit = litSet.has(pil.id);
        ctx.save();
        ctx.strokeStyle = lit ? '#b388ff' : 'rgba(180, 180, 210, 0.55)';
        ctx.fillStyle = lit ? 'rgba(124, 77, 255, 0.32)' : 'rgba(40, 40, 65, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(pil.x, pil.y, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        assets.drawSprite(ctx, 'prop_lightning', pil.x, pil.y - 12, 62, 74, false);
        ctx.fillStyle = lit ? '#d1c4e9' : '#cfd8dc';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(lit ? `⚡ ${pil.name} (Đã sáng)` : `[E] ${pil.name}`, pil.x, pil.y + 42);
        ctx.restore();
      }

      // Phi Thăng Đài in Thần Vực Hỗn Nguyên
      if (ASCENSION_ALTAR.x > vLeft - 140 && ASCENSION_ALTAR.x < vRight + 140 && ASCENSION_ALTAR.y > vTop - 140 && ASCENSION_ALTAR.y < vBottom + 140) {
        ctx.save();
        const ag = ctx.createRadialGradient(ASCENSION_ALTAR.x, ASCENSION_ALTAR.y, 12, ASCENSION_ALTAR.x, ASCENSION_ALTAR.y, ASCENSION_ALTAR.r);
        ag.addColorStop(0, 'rgba(255, 241, 118, 0.42)');
        ag.addColorStop(1, 'rgba(255, 215, 64, 0)');
        ctx.fillStyle = ag;
        ctx.beginPath(); ctx.arc(ASCENSION_ALTAR.x, ASCENSION_ALTAR.y, ASCENSION_ALTAR.r, 0, Math.PI * 2); ctx.fill();
        assets.drawSprite(ctx, ASCENSION_ALTAR.sprite, ASCENSION_ALTAR.x, ASCENSION_ALTAR.y - 8, 128, 128, false);
        ctx.fillStyle = '#ffe082';
        ctx.font = '800 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('✦ [E] Phi Thăng Đài — Thánh Thiên Giới ✦', ASCENSION_ALTAR.x, ASCENSION_ALTAR.y + 68);
        ctx.restore();
      }

      // Khu Chợ Trời Thiên Thành highlight
      const mz = MARKET_ZONE_THIEN_THANH;
      if (mz.x + mz.w > vLeft && mz.x < vRight && mz.y + mz.h > vTop && mz.y < vBottom) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 215, 64, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(mz.x, mz.y, mz.w, mz.h);
        ctx.setLineDash([]);
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const mzLbl = '🏪 Khu Chợ Trời Thiên Thành (Bấm 🏪 để Bày Sạp)';
        const mztw = Math.ceil(ctx.measureText(mzLbl).width);
        ctx.fillStyle = 'rgba(18, 12, 8, 0.78)';
        ctx.beginPath(); ctx.roundRect(mz.x + mz.w / 2 - mztw / 2 - 8, mz.y + 5, mztw + 16, 18, 5); ctx.fill();
        ctx.fillStyle = '#ffe082';
        ctx.fillText(mzLbl, mz.x + mz.w / 2, mz.y + 18);
        ctx.restore();
      }

      // Grand Lôi Đài Tỉ Thí & Live Spectator Fighters
      renderArenaStageAndFighters(ctx, G, vLeft, vRight, vTop, vBottom, now);

      // Enqueue continuous dual-layer animated Waterfalls into Y-sort right ON TOP of Ban Gioc cliff faces!
      if (Array.isArray(WATERFALLS)) {
        for (let wi = 0; wi < WATERFALLS.length; wi++) {
          const wf = WATERFALLS[wi];
          // Lot 1B: Bản Giốc Waterfall in Thảo Nguyên is rendered by hand-painted `macro_r0_bangioc_waterfall` + live foam shimmer!
          if (wf.id === 'wf_mtn_r0_bichvan' && assets.getImage('macro_r0_bangioc_waterfall')) continue;
          if (!isBoxInViewport(wf.x - 220, wf.x + 220, (wf.topY || wf.y) - 140, wf.y + 220, vLeft, vRight, vTop, vBottom, 80)) continue;
          renderQueue.push({
            y: wf.y + 8,
            draw: () => drawContinuousWaterfall(ctx, wf, now),
          });
        }
      }

      // Upgrade 2: Open-World Sect Territories (Perimeter Walls, Main Gate, Buildings, Flag & 5-Min Siege Ring)
      renderOpenWorldSects(ctx, G, vLeft, vRight, vTop, vBottom, now, renderQueue);

      // Player Active Market Stall & Visiting NPCs with Speech Bubbles
      if (G.stall && G.stall.active) {
        const st = G.stall;
        renderQueue.push({
          y: st.y + 30,
          draw: () => {
            drawShadow(ctx, st.x, st.y + 28, 52, 16);
            assets.drawSprite(ctx, 'prop_market_stall', st.x, st.y - 6, 118, 122, false, () => {
              ctx.save();
              ctx.strokeStyle = 'rgba(255, 215, 64, 0.5)';
              ctx.setLineDash([6, 4]);
              ctx.strokeRect(st.x - 40, st.y - 25, 80, 50);
              ctx.restore();
            });
            ctx.fillStyle = 'rgba(20, 14, 30, 0.85)';
            ctx.strokeStyle = '#ffd740';
            ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.roundRect(st.x - 95, st.y - 86, 190, 24, 6); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ffe082';
            ctx.font = '800 11px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`🏪 ${st.name} (${st.items.length} món)`, st.x, st.y - 70);
          },
        });
        for (const v of (st.visitors || [])) {
          const vFeet = v.y + 22;
          renderQueue.push({
            y: vFeet,
            draw: () => {
              drawShadow(ctx, v.x, vFeet, 16, 6);
              assets.drawAnimatedEntity(ctx, v.sprite, v.x, vFeet, 54, 54, {
                flipX: shouldFlipSprite(v.sprite, v.facingLeft ? -1 : 1),
                moving: v.moving,
                now,
                phase: v.animPhase,
              });
              if (v.bubble) {
                ctx.save();
                ctx.font = '700 11px system-ui, sans-serif';
                const tw = Math.min(220, ctx.measureText(v.bubble).width + 18);
                ctx.fillStyle = 'rgba(255, 250, 235, 0.94)';
                ctx.strokeStyle = '#6d4c41';
                ctx.lineWidth = 1.5;
                ctx.beginPath(); ctx.roundRect(v.x - tw / 2, v.y - 62, tw, 24, 8); ctx.fill(); ctx.stroke();
                ctx.fillStyle = '#26180f';
                ctx.textAlign = 'center';
                ctx.fillText(v.bubble, v.x, v.y - 46);
                ctx.restore();
              }
            },
          });
        }
      }

      for (const b of BUILDINGS) {
        if (b.hidden) continue;
        if (b.x + b.w < vLeft - 80 || b.x > vRight + 80 || b.y + b.h < vTop - 80 || b.y > vBottom + 80) continue;
        const bLayer = b.renderLayer === 'ground' ? 'ground' : 'ysort';
        const bFootY = b.y + b.h + (Number(b.footOffsetY) || 0);
        const playerBehindRoof = bLayer === 'ysort' && P && (P.y + 22) < bFootY - 4 && (P.y + 22) > b.y - 24 && P.x > b.x - 14 && P.x < b.x + b.w + 14;
        renderQueue.push({
          y: bLayer === 'ground' ? (-1e8 + b.y * 0.0001) : bFootY,
          draw: () => {
            if (bLayer !== 'ground') drawShadow(ctx, b.x + b.w / 2, b.y + b.h - 2, b.w * 0.55, 16);
            ctx.save();
            if (playerBehindRoof) ctx.globalAlpha = 0.60;
            const bImg = assets.getImage(b.sprite);
            if (bImg) {
              drawGroundedTransformedSprite(ctx, bImg, b.x + b.w / 2, b.y + b.h + 16, b.w + 24, b.h + 44, {
                rotation: b.rotation || 0,
                flipX: Boolean(b.flipX),
                flipY: Boolean(b.flipY),
              });
            } else {
              assets.drawSprite(ctx, b.sprite, b.x + b.w / 2, b.y + b.h / 2 - 6, b.w + 24, b.h + 44, Boolean(b.flipX), () => {
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 224, 178, 0.45)';
                ctx.setLineDash([8, 6]);
                ctx.strokeRect(b.x, b.y, b.w, b.h);
                ctx.restore();
              });
            }
            ctx.restore();
            ctx.save();
            ctx.font = '700 12px system-ui, sans-serif';
            ctx.textAlign = 'center';
            const btw = Math.ceil(ctx.measureText(b.name).width);
            ctx.fillStyle = 'rgba(18, 12, 8, 0.78)';
            ctx.beginPath();
            ctx.roundRect(b.x + b.w / 2 - btw / 2 - 7, b.y - 26, btw + 14, 18, 5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 224, 178, 0.35)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = '#ffe6be';
            ctx.fillText(b.name, b.x + b.w / 2, b.y - 13);
            ctx.restore();
          },
        });
      }

      for (const p of PORTALS) {
        if (isPortalClosed(G, p.id)) continue;
        const pos = getPortalCoords(G, p);
        if (pos.x < vLeft - 120 || pos.x > vRight + 120 || pos.y < vTop - 120 || pos.y > vBottom + 120) continue;
        const locked = p.requiresPillars && (G.thunderPillarsLit || []).length < 3;
        ctx.save();
        if (locked) ctx.globalAlpha = 0.55;
        assets.drawSprite(ctx, p.sprite || 'prop_portal', pos.x, pos.y, 96, 96, false, () => {
          ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(pos.x, pos.y, 28, 0, Math.PI * 2); ctx.fill();
        });
        ctx.restore();
        const title = locked ? `🔒 ${p.name}` : p.name;
        const sub = locked ? `Kích hoạt 3 Trụ Lôi (${(G.thunderPillarsLit || []).length}/3)` : `[E] Vào · ${p.rec}`;
        ctx.save();
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const tw = Math.ceil(ctx.measureText(title).width) + 12;
        ctx.fillStyle = 'rgba(10, 14, 24, 0.78)';
        ctx.beginPath();
        ctx.roundRect(pos.x - tw / 2, pos.y - 64, tw, 18, 4);
        ctx.fill();
        ctx.fillStyle = locked ? '#b0bec5' : '#fff';
        ctx.fillText(title, pos.x, pos.y - 51);
        ctx.font = '10px system-ui, sans-serif';
        const sw = Math.ceil(ctx.measureText(sub).width) + 10;
        ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
        ctx.beginPath();
        ctx.roundRect(pos.x - sw / 2, pos.y + 44, sw, 15, 4);
        ctx.fill();
        ctx.fillStyle = locked ? '#ffab91' : '#fde68a';
        ctx.fillText(sub, pos.x, pos.y + 55);
        ctx.restore();
      }

      const clockInfoNow = getWorldClockInfo(G.worldClock);
      const clockLanternAlpha = clockInfoNow.lanternAlpha || 0;
      const sunShiftX = Math.max(-14, Math.min(14, ((clockInfoNow.hour || 12) - 12) * 1.45));
      const visibleDetails = querySpatialGrid(G.groundDetails, false, vLeft, vRight, vTop, vBottom);
      for (const d of visibleDetails) {
        if (!d || d.hidden || d.onWater || d.x < vLeft - 60 || d.x > vRight + 60 || d.y < vTop - 60 || d.y > vBottom + 60) continue;
        const dLayer = inferDefaultRenderLayer(d);
        const dFootY = d.y + (Number(d.footOffsetY) || 0);
        renderQueue.push({
          y: dLayer === 'ground' ? (-1e8 + d.y * 0.0001) : dFootY,
          draw: () => {
            const sway = (d.sway && !(d.rotation % 360)) ? Math.sin(now * 2.4 + d.x * 0.02 + d.y * 0.015) * 0.09 : 0;
            const dImg = assets.getImage(d.sprite);
            if (dImg) {
              drawGroundedTransformedSprite(ctx, dImg, d.x, d.y, d.drawW, d.drawH, {
                rotation: d.rotation || 0,
                flipX: Boolean(d.flipX),
                flipY: Boolean(d.flipY),
                sway,
              });
            } else {
              assets.drawSwayingSprite(ctx, d.sprite, d.x, d.y, d.drawW, d.drawH, d.flipX, sway);
            }
            if (clockLanternAlpha > 0.04 && (d.sprite === 'prop_stone_lantern' || d.sprite === 'prop_road_signpost')) {
              ctx.save();
              const pulse = 0.88 + 0.12 * Math.sin(now * 4 + d.x);
              const gRad = ctx.createRadialGradient(d.x, d.y - 16, 4, d.x, d.y - 16, 72 * pulse);
              gRad.addColorStop(0, `rgba(255, 224, 130, ${(0.54 * clockLanternAlpha).toFixed(3)})`);
              gRad.addColorStop(1, 'rgba(255, 170, 60, 0)');
              ctx.fillStyle = gRad;
              ctx.beginPath();
              ctx.arc(d.x, d.y - 16, 72 * pulse, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          },
        });
      }

      // Living Ambient World Life (trotting village dogs, pecking chickens, butterflies, gliding birds, chimney smoke & campfires)
      drawAmbientWorldLife(
        ctx,
        assets,
        { ambientCreatures: AMBIENT_CREATURES, smokeEmitters: SMOKE_EMITTERS, campfires: CAMPFIRES },
        vLeft, vRight, vTop, vBottom, now, renderQueue
      );

      // Layer 5: Hand-Crafted Paradise World Scenery Props + Custom Asset Library Items (ground & ysort!)
      const paradiseLights = [];
      enqueueParadiseSceneryProps(ctx, G, renderQueue, paradiseLights, vLeft, vRight, vTop, vBottom, now);
      enqueueCustomMapItems(ctx, ['thien_thanh', 'region_0', 'region_1', 'region_2', 'region_3', 'region_4', 'region_5', 'region_6', 'region_7', 'region_8', 'region_9'], renderQueue, vLeft, vRight, vTop, vBottom);
      G._paradiseLights = paradiseLights;

      const visibleProps = querySpatialGrid(G.props, true, vLeft, vRight, vTop, vBottom);
      for (const t of visibleProps) {
        if (t.hidden) continue;
        if (t.x < vLeft - 180 || t.x > vRight + 180 || t.y < vTop - 180 || t.y > vBottom + 180) continue;
        const w = t.drawW || 96;
        const h = t.drawH || 104;
        const baseY = t.y + (t.kind === 'mountain' ? 24 : t.kind === 'giant_tree' ? 18 : 12);
        const tLayer = inferDefaultRenderLayer(t);
        const tFootY = baseY + (Number(t.footOffsetY) || 0);
        const playerBehindCanopy = tLayer === 'ysort' && P && (t.canFadeCanopy || t.kind === 'tree' || t.kind === 'giant_tree') &&
          (P.y + 22) < tFootY - 2 && (P.y + 22) > baseY - h * 0.86 && Math.abs(P.x - t.x) < w * 0.44;
        renderQueue.push({
          y: tLayer === 'ground' ? (-1e8 + baseY * 0.0001) : tFootY,
          draw: () => {
            if (tLayer !== 'ground') drawShadow(ctx, t.x + sunShiftX * (t.kind === 'mountain' ? 1.2 : 0.7), baseY, w * (t.kind === 'mountain' ? 0.48 : 0.38), t.kind === 'mountain' ? 22 : 12);
            const sway = (t.sway && !(t.rotation % 360)) ? Math.sin(now * 1.9 + t.x * 0.012 + t.y * 0.01) * 0.042 : 0;
            const tImg = assets.getImage(t.sprite);
            ctx.save();
            if (playerBehindCanopy) ctx.globalAlpha = 0.52;
            if (tImg) {
              drawGroundedTransformedSprite(ctx, tImg, t.x, baseY, w, h, {
                rotation: t.rotation || 0,
                flipX: Boolean(t.flipX),
                flipY: Boolean(t.flipY),
                sway,
              });
            } else {
              assets.drawSwayingSprite(ctx, t.sprite, t.x, baseY, w, h, !!t.flipX, sway, () => {
                ctx.fillStyle = '#2a4a2e'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
              });
            }
            ctx.restore();
            // Gentle drifting pink peach blossoms beneath Giant Peach Trees!
            if (t.petalDrop) {
              ctx.save();
              ctx.fillStyle = 'rgba(255, 178, 206, 0.78)';
              for (let k = 0; k < 4; k++) {
                const ph = ((now * 0.35 + k * 0.25 + t.x * 0.01) % 1);
                const px = t.x + Math.sin(now * 1.8 + k * 2.4 + t.x) * (w * 0.34);
                const py = (baseY - h * 0.65) + ph * (h * 0.68);
                ctx.beginPath();
                ctx.ellipse(px, py, 3.2, 2.0, ph * 4, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }
            if (t.label) {
              ctx.save();
              ctx.font = '700 11px system-ui, sans-serif';
              ctx.textAlign = 'center';
              const ltw = Math.ceil(ctx.measureText(t.label).width);
              ctx.fillStyle = 'rgba(18, 12, 8, 0.72)';
              ctx.beginPath();
              ctx.roundRect(t.x - ltw / 2 - 6, baseY - h - 10, ltw + 12, 16, 4);
              ctx.fill();
              ctx.fillStyle = '#ffe6be';
              ctx.fillText(t.label, t.x, baseY - h + 2);
              ctx.restore();
            }
          },
        });
      }

      for (const h of G.H) {
        if (h.t > 0 || h.x < vLeft || h.x > vRight || h.y < vTop || h.y > vBottom) continue;
        const hr = 7.5 + Math.sin(now * 3 + h.x) * 1.5;
        stampFastGlow(ctx, h.x, h.y, hr * 2.1, '#69f0ae', 0.55);
        ctx.fillStyle = '#b9f6ca';
        ctx.beginPath();
        ctx.arc(h.x, h.y, hr, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const v of getAllOverworldNpcs()) {
        if (v.hidden) continue;
        if (v.x < vLeft || v.x > vRight || v.y < vTop || v.y > vBottom) continue;
        const feetY = v.y + 22;
        renderQueue.push({
          y: feetY,
          draw: () => {
            drawShadow(ctx, v.x, feetY, 17, 6.5);
            assets.drawAnimatedEntity(ctx, v.sprite, v.x, feetY, 56, 56, {
              moving: false, now, phase: v.x * 0.03,
              fallbackFn: () => { ctx.fillStyle = v.c || '#ffd54f'; ctx.beginPath(); ctx.arc(v.x, v.y, 15, 0, Math.PI * 2); ctx.fill(); },
            });
          },
        });
        const hqState = v.quest && P.hiddenQuests && P.hiddenQuests[v.id];
        const qMark = v.quest && (!hqState || hqState.status !== 'completed') ? (v.uniqueManual ? '🌟 ' : '📜 ') : '';
        labels.push({ x: v.x, y: v.y - 34, text: `${qMark}${v.nm}`, color: v.uniqueManual ? '#ffe082' : '#fff', hpRatio: null });
        const rec = P.relationships && P.relationships[v.nm];
        const vis = getPersonalityRevealState(P, v.nm, rec);
        if (vis.showPrimary) {
          const { primary } = getNpcPersonality(v);
          labels.push({ x: v.x, y: v.y - 21, text: `[${primary.name}]`, color: primary.color, hpRatio: null });
        }
      }
    } else {
      // Panoramic beacons for Player & Wild Spirit Veins when zoomed 10x out!
      for (const v of (G.wildVeins || [])) {
        ctx.fillStyle = v.owner === 'player' ? '#69f0ae' : '#ffd54a';
        ctx.beginPath(); ctx.arc(v.x, v.y, 85, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#00e5ff';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(P.x, P.y, 95, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  } else {
    // UNIFIED 2.5D LAYERED MULTI-FLOOR DUNGEON MAP (Lot 3A modular artist themes + fallback for un-themed dungeons!)
    G._paradiseLights = null;
    const renderedThemed = renderThemedDungeonWorld(ctx, G, now, vLeft, vRight, vTop, vBottom, renderQueue, renderDungeon100World);
    if (!renderedThemed) {
      renderDungeonWorldRich(ctx, G, now, vLeft, vRight, vTop, vBottom);
      renderDungeonParadiseArtOverlay(ctx, G, now, vLeft, vRight, vTop, vBottom);
    }
  }

  if (!panoramic || dg) {
    // Pooled dust, shallow-water ripples, mount summon aura & Click-to-Move destination wave ring
    renderLocomotionEffects(ctx, G, vLeft, vRight, vTop, vBottom, now);

    for (const r of G.groundRings) {
      if (r.x < vLeft || r.x > vRight || r.y < vTop || r.y > vBottom) continue;
      drawGroundRing(ctx, r, now);
    }

    // Active 1v1 Duel Arena Boundary Ring (light golden-crimson ring + crossed swords badge!)
    if (G.activeDuel && Number.isFinite(G.activeDuel.centerX) && Number.isFinite(G.activeDuel.centerY)) {
      const ad = G.activeDuel;
      ctx.save();
      ctx.strokeStyle = ad.active ? 'rgba(239, 68, 68, 0.72)' : 'rgba(250, 204, 21, 0.78)';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(ad.centerX, ad.centerY, ad.radius || 420, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Real-time online players (Unified Character Pipeline — 100% synced outfits, weapons, mounts, Spirit Rings, Ultra Instinct Aura & visibilityPrefs!)
    const remotePlayers = getVisibleRemotePlayers(G);
    let _renderedRemoteCount = 0;
    for (let i = 0; i < remotePlayers.length; i++) {
      const rp = remotePlayers[i];
      if (!rp || !Number.isFinite(Number(rp.x)) || !Number.isFinite(Number(rp.y))) continue;
      if (rp.x < vLeft - 100 || rp.x > vRight + 100 || rp.y < vTop - 100 || rp.y > vBottom + 100) continue;
      _renderedRemoteCount += 1;
      const feetY = rp.y + 22;
      const rdx = rp.x - (rp._px ?? rp.x);
      const rdy = rp.y - (rp._py ?? rp.y);
      const rDist = Math.hypot(rdx, rdy);
      const rMoving = rDist > 0.35;
      // Facing Flip Hysteresis on remote players: only flip when horizontal motion > 25% of total stride!
      if (rDist > 0.5 && Math.abs(rdx) > rDist * 0.25) rp._facingX = rdx < 0 ? -1 : 1;
      else if (rp._facingX == null) rp._facingX = Math.cos(rp.face || 0) < 0 ? -1 : 1;
      rp._px = rp.x; rp._py = rp.y;
      const rpSoul = SOULS[rp.soulIdx || 0] || SOULS[0];
      const rpOutfit = getCharacterVisualBundle(rp.classId || rpSoul?.id || 'lamnganthao', rp.gender || 'male').showcaseKey;
      const isDuelTarget = G.activeDuel && G.activeDuel.targetId === rp.id;
      const isRedPk = rp.pkMode === 'pk';
      const rpAtkActive = (rp._atkAnimTimer || 0) > 0;
      const rpIsSpec = Boolean(rp.isSpectating || rp.isSpectator);
      const rpStepHz = rMoving ? Math.max(4.5, Math.min(7.2, (rDist * 60) / 36)) : 0;
      rp._walkPhase = ((rp._walkPhase || 0) + rpStepHz * 0.016) % 10000;
      const rpPhase = rMoving ? rp._walkPhase : 0;

      renderQueue.push({
        y: feetY,
        draw: () => {
          drawCharacterUnified(ctx, {
            x: rp.x,
            y: rp.y,
            feetY,
            lv: rp.lv || 1,
            ascended: !!rp.ascended,
            gender: rp.gender || 'male',
            classId: rp.classId || rpSoul?.id || 'lamnganthao',
            classColor: rpSoul?.c || '#80deea',
            outfitKey: rpOutfit,
            weaponSprite: rp.weaponSprite || null,
            weaponType: rp.weaponType || null,
            weaponItem: (rp.weaponRarity || rp.weaponEnh) ? { t: rp.weaponRarity || 0, enh: rp.weaponEnh || 0 } : null,
            mounted: Boolean(rp.isMounted ?? rp.mounted),
            mountId: rp.mountId || 'wind_wolf',
            khinhCongActive: !!rp.khinhCongActive,
            khinhCongAlt: Number(rp.khinhCongAlt || 0),
            med: !!rp.med,
            dir8: Number.isInteger(rp.dir8) ? rp.dir8 : 0,
            facingX: rp._facingX || 1,
            moving: rMoving,
            animState: rp.animState || (rp.isMounted || rp.mounted ? 'mounted' : (rMoving ? 'run' : 'idle')),
            animPhase: rpPhase,
            attacking: rpAtkActive,
            animProgress: rpAtkActive ? (1 - rp._atkAnimTimer / 0.28) : 0,
            atkAngle: rp._atkAngle ?? rp.face ?? 0,
            comboStep: rp._comboStep || 0,
            rings: Array.isArray(rp.rings) ? rp.rings : [],
            visibilityPrefs: rp.visibilityPrefs || null,
            hitFlash: !rpIsSpec && (rp._hurtFlash || 0) > 0,
            alpha: rpIsSpec ? 0.45 : 1.0,
          }, {
            now,
            isLocal: false,
            worldScale: 0.96,
            duelRingColor: rpIsSpec ? null : (isDuelTarget ? '#ffd54a' : (isRedPk ? '#ff5252' : null)),
          });
        },
      });
      const rpPkStyle = getPkNameStyle(rp);
      const rpIsHostileTier = rpPkStyle.id !== 'white';
      labels.push({
        x: rp.x,
        y: rp.y - 46 - ((rp.isMounted || rp.mounted) ? 44 : 0) - (rp.khinhCongActive ? Math.max(28, Number(rp.khinhCongAlt || 32)) : 0),
        text: `${formatCharacterOverheadLabel({
          name: rp.name,
          lv: rp.lv || 1,
          realm: rp.realm,
          prefix: rpIsSpec ? '👻 ' : (rpIsHostileTier ? rpPkStyle.prefix : (isRedPk ? '⚔️ ' : '🟢 ')),
          visibilityPrefs: rp.visibilityPrefs,
        })}${rpIsSpec ? ' (Tiên Hồn)' : ''}`,
        color: rpIsSpec ? '#cbd5e1' : (rpIsHostileTier ? rpPkStyle.color : (isRedPk ? '#fca5a5' : '#ffffff')),
        hpRatio: rpIsSpec ? 0 : Math.max(0, Math.min(1, (rp.hp || 0) / Math.max(1, rp.mhp || 1))),
        isComp: true,
      });
    }
    G._lastRenderedRemoteCount = _renderedRemoteCount;

    // Real-time online players' synced Đệ Tử Thân Truyền / Con Cái / Đồng Hành / Chiến Binh Khô Lâu!
    const remoteComps = getVisibleRemoteCompanions(G);
    for (let i = 0; i < remoteComps.length; i++) {
      const rc = remoteComps[i];
      if (!rc || rc.x < vLeft - 80 || rc.x > vRight + 80 || rc.y < vTop - 80 || rc.y > vBottom + 80) continue;
      if (rc.kind === 'skeleton') {
        renderQueue.push({
          y: rc.y + 18,
          draw: () => drawSkeletonEntity(ctx, rc, now),
        });
        continue;
      }
      const rcFeetY = rc.y + 20;
      const rcSz = rc.kind === 'child' ? 48 : 54;
      const rcSprite = rc.spriteKey || rc.sprite || (rc.id === 'tn' ? 'npc_tieunguyet' : rc.id === 'hd' ? 'npc_lucuyen' : 'disciple_mortal');
      const rcFacing = rc.facingDir != null ? (Number(rc.facingDir) < 0 ? -1 : 1) : ((rc.dir8 >= 5) ? -1 : 1);
      renderQueue.push({
        y: rcFeetY,
        draw: () => {
          drawShadow(ctx, rc.x, rcFeetY, 14, 5.5);
          assets.drawAnimatedEntity(ctx, rcSprite, rc.x, rcFeetY, rcSz, rcSz, {
            flipX: shouldFlipSprite(rcSprite, rcFacing),
            moving: rc.animState === 'run',
            now,
            phase: 1.7 + i,
            fallbackFn: () => {
              const robe = rc.id === 'tn' ? '#f48fb1' : (rc.id === 'hd' ? '#455a64' : (rc.kind === 'child' ? '#ffe082' : '#4fc3f7'));
              ctx.save();
              ctx.fillStyle = robe;
              ctx.strokeStyle = '#1b140e';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.roundRect(rc.x - 10, rcFeetY - 30, 20, 26, 6);
              ctx.fill();
              ctx.stroke();
              ctx.fillStyle = '#f5d0b5';
              ctx.beginPath();
              ctx.arc(rc.x, rcFeetY - 36, 7.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            },
          });
        },
      });
      labels.push({
        x: rc.x,
        y: rc.y - 34,
        text: `${rc.kind === 'child' ? '👶' : '⚔️'} ${rc.name} (${rc.ownerName})`,
        color: rc.kind === 'child' ? '#fde68a' : '#7dd3fc',
        isComp: true,
      });
    }

    const isCreativeMode = Boolean(G._mapEditor?.active && G._mapEditor?.mode === 'creative');
    if (G.companions && !isCreativeMode) {
      for (const c of G.companions) {
        if (c.downTimer > 0) continue;
        const feetY = c.y + 20;
        const cdx = c.x - (c._px ?? c.x);
        const cdy = c.y - (c._py ?? c.y);
        const cMoving = Math.hypot(cdx, cdy) > 0.3;
        if (Math.abs(cdx) > 0.15) c.facingX = cdx < 0 ? -1 : 1;
        else if (c.facingX == null) c.facingX = P.x < c.x ? -1 : 1;
        c._px = c.x; c._py = c.y;
        renderQueue.push({
          y: feetY,
          draw: () => {
            drawShadow(ctx, c.x, feetY, 15, 6);
            assets.drawAnimatedEntity(ctx, c.sprite, c.x, feetY, 52, 52, {
              flipX: shouldFlipSprite(c.sprite, c.facingX), moving: cMoving, now, phase: 1.4,
              fallbackFn: () => { ctx.fillStyle = c.c; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill(); },
            });
          },
        });
        labels.push({ x: c.x, y: c.y - 30, text: c.nm, color: '#b2ebf2', hpRatio: c.hp / c.mhp, isComp: true });
      }
    }

    if (Array.isArray(G.skeletonSummons) && G.skeletonSummons.length) {
      for (let si = 0; si < G.skeletonSummons.length; si++) {
        const sk = G.skeletonSummons[si];
        if (!sk || (sk.remainingMs || 0) <= 0) continue;
        if (sk.x < vLeft - 80 || sk.x > vRight + 80 || sk.y < vTop - 80 || sk.y > vBottom + 80) continue;
        renderQueue.push({
          y: sk.y + 18,
          draw: () => drawSkeletonEntity(ctx, sk, now),
        });
      }
    }

    if (G.retinue && G.retinue.length) {
      for (let ri = 0; ri < G.retinue.length; ri++) {
        const f = G.retinue[ri];
        if (!f || f.downTimer > 0) continue;
        if (f.x < vLeft - 80 || f.x > vRight + 80 || f.y < vTop - 80 || f.y > vBottom + 80) continue;
        const feetY = f.y + 20;
        const fdx = f.x - (f._px ?? f.x);
        const fdy = f.y - (f._py ?? f.y);
        const fMoving = Math.hypot(fdx, fdy) > 0.3;
        if (Math.abs(fdx) > 0.15) f.facingX = fdx < 0 ? -1 : 1;
        else if (f.facingX == null) f.facingX = P.x < f.x ? -1 : 1;
        f._px = f.x; f._py = f.y;
        const fSz = f.kind === 'child' ? 48 : 54;
        renderQueue.push({
          y: feetY,
          draw: () => {
            drawShadow(ctx, f.x, feetY, 15, 6);
            assets.drawAnimatedEntity(ctx, f.sprite || 'disciple_mortal', f.x, feetY, fSz, fSz, {
              flipX: shouldFlipSprite(f.sprite || 'disciple_mortal', f.facingX), moving: fMoving, now, phase: 2.1 + ri,
              fallbackFn: () => { ctx.fillStyle = '#80deea'; ctx.beginPath(); ctx.arc(f.x, f.y, 13, 0, Math.PI * 2); ctx.fill(); },
            });
          },
        });
        labels.push({
          x: f.x, y: f.y - 34,
          text: `${f.kind === 'child' ? '👶' : '⚔️'} ${f.nm || f.name || 'Đệ Tử'} (Lv.${f.lv || 1})`,
          color: f.kind === 'child' ? '#ffe082' : '#80deea',
          hpRatio: f.mhp ? f.hp / f.mhp : null,
          isComp: true,
        });
      }
    }

    if (!G.inSect && !G.inHomestead) for (const e of G.E) {
      if (e.dead || e.x < vLeft || e.x > vRight || e.y < vTop || e.y > vBottom) continue;
      const sz = e.boss ? (e.bossId === 'boss_como' ? 96 : 78) : e.elite ? 66 : 54;
      const lungeMagE = (e.lungeTimer || 0) > 0 ? Math.sin((e.lungeTimer / 0.24) * Math.PI) * 14 : 0;
      const exDraw = e.x + (e.jiggleX || 0) + Math.cos(e.lungeAngle || 0) * lungeMagE;
      const eyDraw = e.y + (e.jiggleY || 0) + Math.sin(e.lungeAngle || 0) * lungeMagE;
      const feetY = eyDraw + sz * 0.36;
      const distToP = Math.hypot(e.x - P.x, e.y - P.y);

      renderQueue.push({
        y: feetY,
        draw: () => {
          if ((e.lv || 1) >= 15 && (e.t === 'npc' || e.t === 'guard' || e.boss)) {
            drawHighRealmAura(ctx, e.lv, exDraw, eyDraw, feetY, now, e.lv >= 64);
          }
          drawShadow(ctx, exDraw, feetY, sz * 0.3, sz * 0.11);
          assets.drawAnimatedEntity(ctx, e.sprite, exDraw, feetY, sz, sz, {
            flipX: shouldFlipSprite(e.sprite, e.facingLeft ? -1 : 1),
            moving: !!e.moving,
            now,
            animTime: e.animTime != null ? e.animTime : now,
            speedScale: e.moving ? Math.max(0.85, Math.min(1.65, (e.visualSpeed || e.moveSpeed || 150) / 145)) : 1,
            phase: e.animPhase || 0,
            hitFlash: e.hit > 0,
            fallbackFn: () => {
              ctx.fillStyle = e.t === 'wolf' ? (e.col || '#8d8d99') : e.t === 'hd' ? '#111' : e.t === 'guard' ? '#ffb300' : e.boss ? '#6a1b9a' : '#4a3a6a';
              ctx.beginPath(); ctx.arc(exDraw, eyDraw, e.r, 0, Math.PI * 2); ctx.fill();
            },
          });
          drawRootedVines(ctx, e, now);
          drawGuardShieldFX(ctx, e, exDraw, eyDraw, e.r, false, now);
        },
      });

      const safeMhp = Number.isFinite(e.mhp) && e.mhp > 0 ? e.mhp : (Number.isFinite(e.maxHp) && e.maxHp > 0 ? e.maxHp : 100);
      const safeHp = Number.isFinite(e.hp) ? Math.max(0, Math.min(safeMhp, e.hp)) : 0;
      const showLabel = e.boss || e.elite || e.arenaOpponent || safeHp < safeMhp || distToP < 280;
      if (showLabel) {
        labels.push({
          x: e.x, y: feetY - sz - 8, text: e.nm,
          color: e.boss || e.arenaOpponent ? '#ffd54a' : e.t === 'hd' ? '#ff8a80' : e.t === 'guard' ? '#ffe082' : e.hostile || e.t === 'rival' ? '#f3c6ff' : '#e0f7fa',
          hpRatio: safeHp < safeMhp || e.boss || e.elite || e.arenaOpponent ? Math.max(0, Math.min(1, safeHp / safeMhp)) : null,
          isBoss: Boolean(e.boss || e.arenaOpponent),
        });
      }
    }

    // Player + Mount (Ground/Flying) + Khinh Công Aerial Flight + Real 4-Frame Stride Animation!
    // STRICT CONSISTENCY: Always uses the player's EXACT equipped `baseOutfitSprite` across Walk, Khinh Công & Meditation!
    const kcActive = !!P.khinhCongActive;
    const kcAlt = P.khinhCongAlt || 0;
    const baseOutfitSprite = getCharacterVisualBundle(sp.id, G.gender).showcaseKey;
    const pSprite = baseOutfitSprite;
    const activeMount = getActiveMount(P);
    const isFlying = !!(activeMount && (activeMount.canFly || activeMount.type === 'flying')) || kcActive;
    const pMoving = !P.med && !P.absorbing && ((G.input && G.input.getMoveVec().mag > 0.1) || P.dt > 0);
    const desiredFacingX = P.facingX || (Math.cos(P.face) < 0 ? -1 : 1);
    const flipX = shouldFlipSprite(pSprite, desiredFacingX);
    const moveMag = Math.hypot(P.vx || 0, P.vy || 0);
    const walkSpeedScale = pMoving ? Math.max(0.75, Math.min(1.55, moveMag / 165)) : 1;
    const lungeMag = (P.atkAnim || 0) > 0 ? Math.sin((P.atkAnim / 0.24) * Math.PI) * 11 : 0;
    const lungeX = Math.cos(P.atkAngle || P.face) * lungeMag;
    const lungeY = Math.sin(P.atkAngle || P.face) * lungeMag;
    let extraLift = 0;
    let extraRot = 0;
    if (P.animTimer > 0 && P.animDuration > 0) {
      const prog = 1 - P.animTimer / P.animDuration;
      if (P.animState === 'attack' && sp.id === 'haothienchuy' && P.comboStep === 2) {
        extraLift = Math.sin(prog * Math.PI) * 16;
      } else if (P.animState === 'cast' && sp.id === 'haothienchuy' && P.activeSkillIdx === 1) {
        extraLift = Math.sin(prog * Math.PI) * 24;
      } else if (P.animState === 'cast' && P.activeSkillIdx === 2) {
        extraLift = Math.sin(prog * Math.PI) * 12;
      } else if (P.animState === 'cast' && (P.activeSkillIdx === 1 || P.activeSkillIdx === 3)) {
        extraRot = Math.sin(prog * Math.PI * 2) * 0.14;
      }
    }
    const stairLift = (!isFlying && Number.isFinite(P.zVisualLiftPx) && P.onSectStairs) ? Math.min(18, Math.round((P.zVisualLiftPx % 16) * 0.65)) : 0;
    const pFeetY = P.y + 22 - stairLift;

    const pAnimProg = (P.animTimer > 0 && P.animDuration > 0) ? Math.max(0, Math.min(1, 1 - P.animTimer / P.animDuration)) : 0;
    const pIsAttacking = P.animTimer > 0 && P.animDuration > 0 && P.animState === 'attack';
    const pIsCasting = P.animTimer > 0 && P.animDuration > 0 && P.animState === 'cast';

    if (!isCreativeMode) {
      renderQueue.push({
        // Flying mounts soar cleanly above trees, rocks & props!
        y: isFlying ? pFeetY + 600 : pFeetY,
        draw: () => {
          drawCharacterUnified(ctx, {
            ...P,
            x: P.x,
            y: P.y,
            vx: P.vx || 0,
            maxSpeed: Math.max(180, moveMag || 240),
            feetY: pFeetY,
            gender: G.gender || 'male',
            appearance: null,
            classId: sp.id,
            classColor: sp.c,
            outfitKey: baseOutfitSprite,
            mounted: !!activeMount,
            mountObj: activeMount,
            khinhCongActive: kcActive,
            khinhCongAlt: kcAlt,
            dir8: Number.isInteger(P.dir8) ? P.dir8 : 0,
            facingX: desiredFacingX,
            moving: pMoving,
            animState: P.locomotion?.animState || (activeMount ? 'mounted' : (pMoving ? 'run' : 'idle')),
            animPhase: P.locomotion?.animPhase || 0,
            attacking: pIsAttacking,
            casting: pIsCasting,
            animProgress: pAnimProg,
            hitFlash: !Boolean(P.isSpectating || G.dungeon?.ghostMode) && ((P.hurtFlash || 0) > 0 || P.inv > 0.18),
            alpha: (P.isSpectating || G.dungeon?.ghostMode) ? 0.45 : (P.inv > 0 ? 0.62 : 1.0),
            visibilityPrefs: P.visibilityPrefs || null,
          }, {
            now,
            isLocal: true,
            mountAnim: G.mountAnim,
            guardShieldFn: (c2, gx, gy) => drawGuardShieldFX(c2, P, gx, gy, 16, true, now),
            lungeX,
            lungeY,
            extraLift,
            extraRot,
            walkSpeedScale,
            worldScale: 1.0,
          });
        },
      });

      // Local Player Overhead Nameplate honoring Visibility Settings (showLevel & showRealm) + Tiên Hồn status!
      // Layer 4: ALWAYS floats cleanly >= 12px above mounted/flying rider's head!
      const localIsSpec = Boolean(P.isSpectating || G.dungeon?.ghostMode);
      const localPkStyle = getPkNameStyle(P);
      const mountHeadLift = activeMount ? Math.max(26, (activeMount.altitude || 0) + 18) : 0;
      const flyHeadLift = kcActive ? Math.max(28, kcAlt || 32) : kcAlt;
      labels.push({
        x: P.x,
        y: pFeetY - 76 - mountHeadLift - flyHeadLift,
        text: `${formatCharacterOverheadLabel({
          name: P.name || 'Tu Sĩ',
          lv: P.lv || 1,
          prefix: localIsSpec ? '👻 ' : localPkStyle.prefix,
          visibilityPrefs: P.visibilityPrefs,
        })}${localIsSpec ? ' (Tiên Hồn)' : ''}`,
        color: localIsSpec ? '#cbd5e1' : (localPkStyle.id === 'white' ? '#ffffff' : localPkStyle.color),
        isComp: true,
      });
    }

    renderQueue.sort((a, b) => a.y - b.y);
    for (const item of renderQueue) item.draw();
    // Layer 6: Ambient Lantern / Crystal / Incense Point Lights after Y-Sorted world entities
    if (Array.isArray(G._paradiseLights) && G._paradiseLights.length) {
      drawQueuedAmbientLights(ctx, G._paradiseLights, now);
      G._paradiseLights = null;
    }
    drawLabelsAntiOverlap(ctx, labels, G.cam?.zoom || 1.0);

    // Bullets (faction-specific shaped basic attacks & elemental projectiles — ZERO shadowBlur, pre-baked fast glow + bright trails!)
    for (const b of G.B) {
      if (b.x < vLeft || b.x > vRight || b.y < vTop || b.y > vBottom) continue;
      ctx.save();
      const ang = Math.atan2(b.vy, b.vx);
      const c1 = b.c || '#ffd54a';
      const c2 = b.c2 || '#ffffff';
      stampFastGlow(ctx, b.x, b.y, Math.max(14, (b.r || 8) * 2.2), c1, 0.58);
      ctx.strokeStyle = c1;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(3, (b.r || 8) * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(ang) * Math.max(20, (b.r || 8) * 2.6), b.y - Math.sin(ang) * Math.max(20, (b.r || 8) * 2.6));
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (b.shape === 'sword_wave') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = c1; ctx.lineWidth = 5.2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(-4, 0, b.r * 1.75, -0.95, 0.95); ctx.stroke();
        ctx.strokeStyle = c2; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(-2, 0, b.r * 1.5, -0.78, 0.78); ctx.stroke();
      } else if (b.shape === 'ice_shard') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = c1;
        ctx.beginPath();
        ctx.moveTo(b.r * 2.0, 0); ctx.lineTo(-b.r * 0.4, -b.r * 0.75);
        ctx.lineTo(-b.r * 1.6, 0); ctx.lineTo(-b.r * 0.4, b.r * 0.75);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath();
        ctx.moveTo(b.r * 1.3, 0); ctx.lineTo(-b.r * 0.6, -b.r * 0.28); ctx.lineTo(-b.r * 0.6, b.r * 0.28);
        ctx.closePath(); ctx.fill();
      } else if (b.shape === 'dart') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = c2; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(-b.r * 2.6, 0); ctx.lineTo(b.r * 0.2, 0); ctx.stroke();
        ctx.fillStyle = c1;
        ctx.beginPath();
        ctx.moveTo(b.r * 2.1, 0); ctx.lineTo(-b.r * 0.9, -b.r * 0.55);
        ctx.lineTo(-b.r * 0.3, 0); ctx.lineTo(-b.r * 0.9, b.r * 0.55);
        ctx.closePath(); ctx.fill();
      } else if (b.shape === 'gear_blade') {
        ctx.translate(b.x, b.y);
        ctx.rotate(now * 16);
        ctx.fillStyle = c1;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const ga = (k / 8) * Math.PI * 2;
          const rr = k % 2 === 0 ? b.r * 1.35 : b.r * 0.65;
          if (k === 0) ctx.moveTo(Math.cos(ga) * rr, Math.sin(ga) * rr);
          else ctx.lineTo(Math.cos(ga) * rr, Math.sin(ga) * rr);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(0, 0, b.r * 0.35, 0, Math.PI * 2); ctx.fill();
      } else if (b.shape === 'fan_wave' || b.shape === 'brush_ink') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = c1; ctx.lineWidth = 5.4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(-6, 0, b.r * 1.65, -0.85, 0.85); ctx.stroke();
        ctx.strokeStyle = c2; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(-10, 0, b.r * 1.15, -0.7, 0.7); ctx.stroke();
      } else if (b.shape === 'sound_wave') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = c1; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(-2, 0, b.r * 1.35, -1.05, 1.05); ctx.stroke();
        ctx.strokeStyle = c2; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(-8, 0, b.r * 0.9, -0.9, 0.9); ctx.stroke();
      } else if (b.shape === 'lightning_bolt') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.strokeStyle = c1; ctx.lineWidth = 4.0; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-b.r * 2.1, 0); ctx.lineTo(-b.r * 0.7, -b.r * 0.65);
        ctx.lineTo(b.r * 0.4, b.r * 0.55); ctx.lineTo(b.r * 1.9, 0);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (b.shape === 'talisman') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = c1;
        ctx.fillRect(-b.r * 1.25, -b.r * 0.65, b.r * 2.5, b.r * 1.3);
        ctx.strokeStyle = c2; ctx.lineWidth = 1.6;
        ctx.strokeRect(-b.r * 1.25, -b.r * 0.65, b.r * 2.5, b.r * 1.3);
        ctx.beginPath(); ctx.moveTo(-b.r * 0.6, 0); ctx.lineTo(b.r * 0.6, 0); ctx.stroke();
      } else if (b.shape === 'star_orb' || b.shape === 'prism_beam') {
        ctx.translate(b.x, b.y);
        ctx.rotate(now * 6 + ang);
        ctx.fillStyle = c1;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const sa = (k / 8) * Math.PI * 2;
          const rr = k % 2 === 0 ? b.r * 1.45 : b.r * 0.48;
          if (k === 0) ctx.moveTo(Math.cos(sa) * rr, Math.sin(sa) * rr);
          else ctx.lineTo(Math.cos(sa) * rr, Math.sin(sa) * rr);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(0, 0, b.r * 0.42, 0, Math.PI * 2); ctx.fill();
      } else if (b.shape === 'ghost_flame' || b.shape === 'alchemy_flame' || b.shape === 'chaos_rift') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = c1;
        ctx.beginPath();
        ctx.moveTo(b.r * 1.45, 0);
        ctx.quadraticCurveTo(0, -b.r * 1.15, -b.r * 1.85, 0);
        ctx.quadraticCurveTo(0, b.r * 1.15, b.r * 1.45, 0);
        ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.arc(b.r * 0.25, 0, b.r * 0.48, 0, Math.PI * 2); ctx.fill();
      } else if (b.shape === 'feather_flame' || b.trail === 'feather') {
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = c1;
        ctx.beginPath(); ctx.ellipse(0, 0, b.r * 1.75, b.r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c2;
        ctx.beginPath(); ctx.ellipse(b.r * 0.35, 0, b.r * 0.85, b.r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
      } else if (b.trail === 'phoenix') {
        ctx.fillStyle = '#ff6d00';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff176';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.52, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = c1;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // Persistent MOBA Entities: Walls, Boomerangs, Hooks, Tethers, Dual-Star Lasers, Beams, Summons, Traps & Octagonal Shields!
    drawActiveMobaEntities(ctx, G, vLeft, vRight, vTop, vBottom, now);

    if (G.tribulation && G.tribulation.active) {
      const tb = G.tribulation;
      const rad = tb.radius || TRIB_RADIUS || 340;
      const boost = !!tb.intruderActive;
      // Rotating Vòng Lôi Vực Thiên Kiếp (340px)
      ctx.save();
      ctx.translate(tb.cx, tb.cy);
      const rg = ctx.createRadialGradient(0, 0, rad * 0.25, 0, 0, rad);
      rg.addColorStop(0, boost ? 'rgba(180, 20, 60, 0.08)' : 'rgba(90, 40, 160, 0.06)');
      rg.addColorStop(0.85, boost ? 'rgba(255, 23, 68, 0.22)' : 'rgba(124, 77, 255, 0.16)');
      rg.addColorStop(1, boost ? 'rgba(255, 23, 68, 0.42)' : 'rgba(179, 136, 255, 0.34)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill();

      ctx.rotate(now * (boost ? 0.95 : 0.45));
      ctx.strokeStyle = boost ? '#ff1744' : '#b388ff';
      ctx.lineWidth = boost ? 5 : 3.5;
      ctx.setLineDash([18, 10]);
      ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([8, 12]);
      ctx.beginPath(); ctx.arc(0, 0, rad - 16, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      for (const s of tb.strikes) {
        const prog = 1 - Math.max(0, s.delay / s.maxDelay);
        ctx.fillStyle = s.boosted
          ? `rgba(255, 23, 68, ${0.22 + prog * 0.35})`
          : `rgba(179, 136, 255, ${0.16 + prog * 0.26})`;
        ctx.strokeStyle = s.boosted ? '#ff1744' : '#e040fb';
        ctx.lineWidth = s.boosted ? 4.5 : 3;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * prog, 0, Math.PI * 2); ctx.stroke();
      }
    }

    drawSkillTelegraph(ctx, G, now);
    drawFX(ctx, G.FX, { cx: camCX, cy: camCY }, VW, VH, zoom);
    if (!dg && !G.inCelestialRealm && !G.inHomestead && !G.inSect && !panoramic) {
      drawWorldClimateEffects(ctx, vLeft, vRight, vTop, vBottom);
      if ((P.shockTimer || 0) > 0) {
        ctx.save();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2.4;
        for (let k = 0; k < 3; k++) {
          const a = now * 14 + k * 2.1;
          ctx.beginPath();
          ctx.moveTo(P.x + Math.cos(a) * 18, P.y - 14 + Math.sin(a) * 14);
          ctx.lineTo(P.x + Math.cos(a + 0.8) * 6, P.y + Math.sin(a + 0.8) * 6);
          ctx.lineTo(P.x + Math.cos(a + 1.9) * 20, P.y + 10 + Math.sin(a + 1.9) * 12);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    renderInWorldFishing(ctx, G, now);
    // Hover / Click-to-interact NPC Selection Ring
    const selNpc = G.hoveredNpc || G.pendingNpcInteract;
    if (selNpc && Number.isFinite(selNpc.x) && Number.isFinite(selNpc.y)) {
      const pulse = 1 + Math.sin(now * 6) * 0.08;
      const rr = (selNpc.radius || 26) * pulse;
      ctx.save();
      ctx.strokeStyle = '#ffd54f';
      ctx.fillStyle = 'rgba(255, 213, 79, 0.16)';
      ctx.lineWidth = Math.max(2, 2.6 / Math.max(0.35, zoom));
      ctx.beginPath();
      ctx.ellipse(selNpc.x, selNpc.y + 8, rr, rr * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Small golden chevron above NPC head
      const arrowY = selNpc.y - 52 + Math.sin(now * 6) * 3;
      ctx.fillStyle = '#ffe082';
      ctx.beginPath();
      ctx.moveTo(selNpc.x, arrowY + 7);
      ctx.lineTo(selNpc.x - 6, arrowY);
      ctx.lineTo(selNpc.x + 6, arrowY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    drawPCReticle(ctx, G);
  }

    if (!dg && !G.inCelestialRealm && !G.inHomestead && !G.inSect && !panoramic) {
      // Stage 5: Sect Overworld Entrance Gate (in world space!)
      const sg = SECT_OVERWORLD_GATE;
      if (sg.x >= vLeft - 160 && sg.x <= vRight + 160 && sg.y >= vTop - 160 && sg.y <= vBottom + 160) {
        const sgImg = assets.getImage('sect_gate');
        if (sgImg) ctx.drawImage(sgImg, sg.x - 75, sg.y - 78, 150, 136);
        ctx.save();
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const sgLabel = `⛩️ ${G.P?.sect?.founded ? G.P.sect.name : 'Đỉnh Linh Sơn (Lập Sơn Môn)'} [E]`;
        const sgtw = Math.ceil(ctx.measureText(sgLabel).width);
        ctx.fillStyle = 'rgba(18, 12, 8, 0.78)';
        ctx.beginPath();
        ctx.roundRect(sg.x - sgtw / 2 - 7, sg.y + 60, sgtw + 14, 18, 5);
        ctx.fill();
        ctx.fillStyle = '#ffd54f';
        ctx.fillText(sgLabel, sg.x, sg.y + 73);
        ctx.restore();
      }
      // Stage 4: Overworld Homestead Entrance Gate & Safe Gathering Nodes (in world space!)
      const hg = HOMESTEAD_OVERWORLD_GATE;
      if (hg.x >= vLeft - 140 && hg.x <= vRight + 140 && hg.y >= vTop - 140 && hg.y <= vBottom + 140) {
        const hgImg = assets.getImage('prop_homestead_gate');
        if (hgImg) ctx.drawImage(hgImg, hg.x - 56, hg.y - 74, 112, 132);
        ctx.save();
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const hgLabel = '🏡 Cổng Gia Viên Ven Sông [E]';
        const hgtw = Math.ceil(ctx.measureText(hgLabel).width);
        ctx.fillStyle = 'rgba(18, 12, 8, 0.78)';
        ctx.beginPath();
        ctx.roundRect(hg.x - hgtw / 2 - 7, hg.y + 56, hgtw + 14, 18, 5);
        ctx.fill();
        ctx.fillStyle = '#a5d6a7';
        ctx.fillText(hgLabel, hg.x, hg.y + 69);
        ctx.restore();
      }
      renderGatherNodes(ctx, vLeft, vRight, vTop, vBottom, now);
    }
  // Localhost-only F9 Map Layout Editor overlay (Geometry Audit + Gold Selection Gizmo; 100% inert on Live!)
  renderMapLayoutEditorOverlay(ctx, G, vLeft, vRight, vTop, vBottom, now);
  ctx.restore();

  if (!dg && !G.inCelestialRealm && !G.inHomestead && !G.inSect && !panoramic) {
    const curReg = getRegionAt(P.x, P.y);
    const syncedWeather = getSyncedWeatherAt(curReg ? curReg.id : 0);
    const syncWaveT = getSyncedOceanCycle().waveTimeSec;
    drawWeatherParticles(ctx, curReg, VW, VH, syncWaveT, syncedWeather);
    drawScreenClimateOverlay(ctx, VW, VH, G.envState, syncWaveT);
    drawDayNightTint(ctx, VW, VH, G.worldClock, syncedWeather);
  }

  // Layer 7: Pooled Biome Atmosphere Particles (Petals, Butterflies, Dandelions, Gulls, Dungeon Mist/Wisps)
  if (!panoramic) {
    drawBiomeAtmosphereParticles(ctx, G, VW, VH, now, G.controlMode === 'mobile');
  }

  if (G.tribulation && G.tribulation.skyAlpha > 0) {
    const boost = !!G.tribulation.intruderActive;
    ctx.fillStyle = boost
      ? `rgba(55, 8, 28, ${Math.min(0.62, G.tribulation.skyAlpha + 0.14)})`
      : `rgba(14, 10, 34, ${G.tribulation.skyAlpha})`;
    ctx.fillRect(0, 0, VW, VH);
    if (G.tribulation.flash > 0) {
      ctx.fillStyle = boost
        ? `rgba(255, 110, 140, ${G.tribulation.flash * 0.48})`
        : `rgba(210, 245, 255, ${G.tribulation.flash * 0.45})`;
      ctx.fillRect(0, 0, VW, VH);
    }
    if (boost || (G.tribulation.warningTimer || 0) > 0) {
      ctx.save();
      const bw = Math.min(VW - 28, 620);
      const bx = (VW - bw) / 2;
      const by = 68;
      ctx.fillStyle = 'rgba(136, 14, 48, 0.90)';
      ctx.strokeStyle = '#ff5252';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(bx, by, bw, 40, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff59d';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ THIÊN KIẾP LIÊN ĐỚI! CÓ KẺ XEN VÀO — SÁT THƯƠNG THIÊN LÔI TĂNG 500%! ⚡', VW / 2, by + 25);
      ctx.restore();
    }
  }

  if (dg && dg.isDungeon100) {
    renderDungeon100Overlay(ctx, G, VW, VH, now);
  } else {
    hideDungeonHudBar();
  }

  // Global 15-Min Timed Portal Consolidated Banner (shown strictly ONCE per wave on Overworld, with ✕ close button!)
  const portalBanner = (!G.pause && !dg) ? getActiveGlobalPortalBanner() : null;
  if (portalBanner) {
    ctx.save();
    const isMob = G.controlMode === 'mobile';
    const safeMob = isMob ? getMobileHudSafeZone(VW, VH, G) : null;
    const bw = isMob ? Math.max(180, Math.min(356, safeMob.safeWidth)) : Math.min(680, VW - 28);
    const bh = isMob ? 30 : 34;
    const bx = isMob ? Math.round(safeMob.safeLeft + (safeMob.safeWidth - bw) / 2) : Math.round((VW - bw) / 2);
    const by = isMob ? 8 : 54;
    const closeSize = isMob ? 22 : 24;
    const cx = bx + bw - closeSize - 6;
    const cy = by + Math.round((bh - closeSize) / 2);
    G._portalBannerRect = { x: bx, y: by, w: bw, h: bh, dungeonId: portalBanner.dungeonId };
    G._portalBannerCloseRect = { x: cx, y: cy, w: closeSize, h: closeSize };
    ctx.fillStyle = '#FFFCE0';
    ctx.strokeStyle = '#8C5B16';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3B1E06';
    ctx.font = isMob ? '800 10.5px system-ui, sans-serif' : '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const maxChars = isMob ? 58 : 92;
    const clipTxt = portalBanner.text.length > maxChars ? portalBanner.text.slice(0, maxChars - 2) + '…' : portalBanner.text;
    ctx.fillText(clipTxt, bx + (bw - closeSize - 10) / 2, by + (isMob ? 19 : 22));
    // Crisp ✕ close button on right edge
    ctx.fillStyle = '#7A4E12';
    ctx.beginPath();
    ctx.roundRect(cx, cy, closeSize, closeSize, 5);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.fillText('✕', cx + closeSize / 2, cy + closeSize / 2 + 4);
    ctx.restore();
  } else {
    G._portalBannerRect = null;
    G._portalBannerCloseRect = null;
  }

  drawHUD(ctx, G, VW, VH, now);
}
