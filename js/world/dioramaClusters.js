// ============================================================================
// HAND-CRAFTED LIVING DIORAMA CLUSTERS & AMBIENT LIFE (v1.8.7)
//
// ZERO isolated token houses or sparse random trees!
// Every settlement, harbor, forest, oasis, snow village, swamp & sanctuary
// is composed as a coherent, storytelling architectural + botanical cluster:
//   - Village Diorama: 1-2 cottages facing the road + firewood shed tucked on wall
//     + bamboo-fenced veggie/flower garden + giant peach/banyan anchor tree
//     + village well/jars/stall + trotting yellow dog + pecking chickens
//     + butterflies + rising warm chimney smoke!
//   - Harbor & Fishing Hamlet: pier + moored wooden boat + bamboo fish traps
//     + fishing cottage + mossy bank rocks + reeds + gliding river birds!
//   - Deep Forest / Bandit Camp / Ancient Ruins: layered canopy groves, fallen logs,
//     ferns, palisade tents + crackling campfires + overgrown stone arches!
//   - Biome-Authentic Clusters for Desert Oasis, Snow Village, Swamp & Supernatural!
// ============================================================================

import { WORLD_SEED, deterministicWorldHash } from '../core/worldClock.js';

/**
 * Find the nearest road point & facing direction to align cottages cleanly toward the road.
 */
function findNearestRoadDir(x, y, roads, regionId) {
  let bestD2 = Infinity;
  let bestPt = null;
  for (let i = 0; i < roads.length; i++) {
    const rd = roads[i];
    if (rd.regionId !== regionId) continue;
    if (x < rd.minX - 600 || x > rd.maxX + 600 || y < rd.minY - 600 || y > rd.maxY + 600) continue;
    const pts = rd.points;
    for (let j = 0; j < pts.length; j += 2) {
      const dx = pts[j].x - x;
      const dy = pts[j].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestPt = pts[j];
      }
    }
  }
  return bestPt ? { x: bestPt.x, y: bestPt.y, dist: Math.sqrt(bestD2) } : null;
}

/**
 * Minimum distance from (x, y) to any sampled spline road centerline (prevents blocking roads!).
 */
export function minDistToRoads(x, y, roads, regionId) {
  let bestD2 = Infinity;
  for (let i = 0; i < roads.length; i++) {
    const rd = roads[i];
    if (regionId != null && rd.regionId !== regionId) continue;
    if (x < rd.minX - 240 || x > rd.maxX + 240 || y < rd.minY - 240 || y > rd.maxY + 240) continue;
    const pts = rd.points;
    for (let j = 0; j < pts.length; j++) {
      const dx = pts[j].x - x;
      const dy = pts[j].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) bestD2 = d2;
    }
  }
  return Math.sqrt(bestD2);
}

/**
 * Build Hand-Crafted Diorama Clusters + Ambient Life across ALL 10 continents!
 * Returns { clusters, dioramaProps, dioramaDetails, ambientCreatures, smokeEmitters, campfires }.
 */
export function buildDioramaClusters({
  regions,
  roads,
  rivers,
  bridges,
  subBiomes,
  landmarks,
  buildings = null,
  npcs = null,
  coastalPiers,
  portals,
  evalMargin,
  isInWater,
  isOnBridge,
  cliffColliders,
}) {
  const clusters = [];
  const dioramaProps = [];
  const dioramaDetails = [];
  const ambientCreatures = [];
  const smokeEmitters = [];
  const campfires = [];

  const placedCenters = [];
  const allBuildings = Array.isArray(buildings) && buildings.length ? buildings : (landmarks || []);

  const isSpaceClearForProp = (regionId, x, y, minRoadDist = 68, allowWater = false, clearanceR = 24, ignoreBldgId = null) => {
    if (evalMargin(regionId, x, y) < (allowWater ? -60 : 210)) return false;
    const r = regions[regionId];
    if (r) {
      const c = r.cityRect;
      if (x >= c.x - 50 && x <= c.x + c.w + 50 && y >= c.y - 50 && y <= c.y + c.h + 50) return false;
    }
    // Rule 1: Dry-land props MUST stay >= +50px outside ALL lakes (Hồ Thanh Vân), rivers & water!
    if (!allowWater && isInWater(x, y, 50 + clearanceR)) return false;
    if (isOnBridge(x, y, 78)) return false;
    if (minRoadDist > 0 && minDistToRoads(x, y, roads, regionId) < minRoadDist + clearanceR * 0.5) return false;
    if (cliffColliders && cliffColliders.some((cc) => Math.hypot(x - cc.x, y - cc.y) < cc.r + 36)) return false;
    if (portals && portals.some((p) => Math.hypot(x - p.x, y - p.y) < 130)) return false;
    // Rule 3: NEVER overlap ANY building roof (+30px + visual canopy clearance) or south front door (+70px)!
    const sidePad = 30 + clearanceR;
    const frontPad = 70 + clearanceR;
    for (let bi = 0; bi < allBuildings.length; bi++) {
      const bl = allBuildings[bi];
      if (!bl || (ignoreBldgId && bl.id === ignoreBldgId)) continue;
      if (bl.regionId != null && bl.regionId !== regionId) continue;
      if (x >= bl.x - sidePad && x <= bl.x + bl.w + sidePad && y >= bl.y - sidePad && y <= bl.y + bl.h + sidePad) return false;
      if (x >= bl.x - 16 - clearanceR && x <= bl.x + bl.w + 16 + clearanceR && y >= bl.y + bl.h && y <= bl.y + bl.h + frontPad) return false;
    }
    // Rule 4: Keep >= 95px clear of all NPCs
    if (Array.isArray(npcs)) {
      for (let ni = 0; ni < npcs.length; ni++) {
        const n = npcs[ni];
        if (n && Math.hypot(x - n.x, y - n.y) < 95) return false;
      }
    }
    return true;
  };

  const findCleanSpiralPos = (regionId, ox, oy, minRoadDist, allowWater, clearanceR, ignoreBldgId = null) => {
    if (isSpaceClearForProp(regionId, ox, oy, minRoadDist, allowWater, clearanceR, ignoreBldgId)) {
      return { x: Math.round(ox), y: Math.round(oy) };
    }
    const golden = 2.399963229728653;
    const minStep = Math.max(68, clearanceR * 1.4);
    for (let k = 0; k < 16; k++) {
      const dist = minStep + ((k + 1) / 16) * (320 - minStep);
      const nx = Math.round(ox + Math.cos(k * golden) * dist);
      const ny = Math.round(oy + Math.sin(k * golden) * dist);
      if (isSpaceClearForProp(regionId, nx, ny, minRoadDist, allowWater, clearanceR, ignoreBldgId)) {
        return { x: nx, y: ny };
      }
    }
    return null;
  };

  const addPropSafe = (regionId, obj, minRoadDist = 64) => {
    const visualR = obj.onWater ? 12 : Math.max(obj.r || 22, Math.round((obj.drawW || 110) * 0.34));
    const pos = findCleanSpiralPos(regionId, obj.x, obj.y, minRoadDist, !!obj.onWater, visualR);
    if (!pos) return false;
    // Prevent solid prop stacking on top of each other
    if (dioramaProps.some((p) => p.regionId === regionId && Math.hypot(p.x - pos.x, p.y - pos.y) < Math.max(44, ((p.r || 18) + (obj.r || 18)) * 1.1))) {
      return false;
    }
    dioramaProps.push({ ...obj, x: pos.x, y: pos.y, regionId });
    return true;
  };

  const addDetailSafe = (regionId, obj, minRoadDist = 42, opts = {}) => {
    const visualR = obj.onWater ? 10 : Math.max(12, Math.round((obj.drawW || 48) * 0.22));
    if (!isSpaceClearForProp(regionId, obj.x, obj.y, minRoadDist, !!obj.onWater, visualR, opts.ignoreBldgId || null)) return false;
    dioramaDetails.push({ ...obj, regionId });
    return true;
  };

  // =========================================================================
  // 1. DRESS EVERY EXISTING WORLD LANDMARK INTO A FULL STORYTELLING DIORAMA!
  //    NO lone cottage, NO bare inn, NO lonely shrine, NO empty bandit camp!
  // =========================================================================
  for (let i = 0; i < landmarks.length; i++) {
    const b = landmarks[i];
    const cx = Math.round(b.x + b.w * 0.5);
    const cy = Math.round(b.y + b.h * 0.5);
    const ri = b.regionId;
    const kind = b.landmarkKind || 'village_cottage';
    const isSnow = ri === 8;
    const isDesert = ri === 5;
    const isSwamp = ri === 1 || ri === 6 || ri === 7;
    const roadHint = findNearestRoadDir(cx, cy, roads, ri);
    const faceLeft = roadHint ? roadHint.x < cx : (i % 2 === 0);

    // Upgrade Snow Region cottages to cozy snow-covered cabins!
    if (isSnow && kind === 'village_cottage') {
      b.sprite = 'prop_snow_cabin';
    }

    if (kind === 'village_cottage' || kind === 'roadside_inn' || kind === 'roadside_tea') {
      clusters.push({ id: `dio_vill_${b.id}`, regionId: ri, kind: isSnow ? 'snow_village' : 'village', cx, cy, name: b.name });
      placedCenters.push({ x: cx, y: cy, r: 220 });

      // (a) Firewood lean-to shed tucked snugly right against the side wall of the house!
      const sideSign = faceLeft ? 1 : -1;
      addDetailSafe(ri, {
        x: Math.round(cx + sideSign * (b.w * 0.56 + 18)),
        y: Math.round(cy + 14),
        drawW: 58, drawH: 52,
        sprite: 'prop_firewood_shed',
        flipX: sideSign < 0, sway: false,
      }, 36);

      // (b) Bamboo-fenced vegetable & wildflower garden beside courtyard (on snow, place snow pine + rock instead of duplicate shed!)
      if (!isDesert && !isSnow) {
        addDetailSafe(ri, {
          x: Math.round(cx - sideSign * (b.w * 0.65 + 48)),
          y: Math.round(cy + 32),
          drawW: 96, drawH: 70,
          sprite: 'prop_veggie_garden',
          flipX: i % 2 === 1, sway: false,
        }, 44);
      } else if (isSnow) {
        addPropSafe(ri, {
          x: Math.round(cx - sideSign * (b.w * 0.65 + 62)),
          y: Math.round(cy + 10),
          r: 22, drawW: 122, drawH: 132,
          sprite: 'prop_tree_snow',
          flipX: i % 2 === 1, kind: 'tree', sway: true, canFadeCanopy: true,
        }, 52);
      }

      // (c) Giant signature anchor tree (Giant Peach / Banyan / Snow Pine / Palm) framing courtyard cleanly OUTSIDE house roof!
      const heroTree = isSnow
        ? 'prop_snow_pine_giant'
        : isDesert
          ? 'prop_palm'
          : (i % 2 === 0 ? 'prop_peach_giant' : 'prop_banyan_giant');
      addPropSafe(ri, {
        x: Math.round(cx + sideSign * (b.w * 0.55 + 128)),
        y: Math.round(cy - b.h * 0.5 - 88),
        r: 28, drawW: 164, drawH: 172,
        sprite: heroTree, flipX: i % 2 === 1,
        kind: 'giant_tree', sway: true, canFadeCanopy: true,
        petalDrop: heroTree === 'prop_peach_giant',
      }, 68);

      // (d) Courtyard well / water jars / millstone OR roadside wooden stall!
      addDetailSafe(ri, {
        x: Math.round(cx + (faceLeft ? -56 : 56)),
        y: Math.round(cy + b.h * 0.5 + 38),
        drawW: kind === 'roadside_inn' ? 78 : 66,
        drawH: kind === 'roadside_inn' ? 72 : 62,
        sprite: kind === 'roadside_inn' ? 'prop_market_stall' : 'prop_village_well',
        flipX: false, sway: false,
      }, 42);

      // (e) Warm stone lantern & wildflower tufts by the doorstep
      addDetailSafe(ri, {
        x: Math.round(cx + (faceLeft ? -b.w * 0.42 : b.w * 0.42)),
        y: Math.round(cy + b.h * 0.45 + 16),
        drawW: 38, drawH: 52, sprite: 'prop_stone_lantern', flipX: false, sway: false,
      }, 30);

      // (f) Warm rising cooking smoke from chimney!
      smokeEmitters.push({
        x: Math.round(cx + (sideSign * 18)),
        y: Math.round(b.y + 8),
        regionId: ri,
      });

      // (g) Warm crackling hearth fire for snow villages
      if (isSnow) {
        campfires.push({ x: Math.round(cx - sideSign * 64), y: Math.round(cy + 46), regionId: ri });
      }

      // (h) Living Ambient Creatures (non-blocking, ultra-lightweight CPU!)
      if (!isSnow && !isDesert) {
        // Yellow village dog trotting lazily in front yard
        ambientCreatures.push({
          kind: 'dog',
          sprite: 'ambient_yellow_dog',
          homeX: Math.round(cx + (faceLeft ? -36 : 36)),
          homeY: Math.round(cy + b.h * 0.5 + 34),
          radius: 54,
          speed: 22,
          phase: i * 1.7,
          drawW: 34, drawH: 30,
          regionId: ri,
        });
        // Rural rooster & hen pecking near the veggie garden
        ambientCreatures.push({
          kind: 'chicken',
          sprite: 'ambient_chicken_flock',
          homeX: Math.round(cx - sideSign * (b.w * 0.55 + 34)),
          homeY: Math.round(cy + 56),
          radius: 44,
          speed: 15,
          phase: i * 2.3 + 0.8,
          drawW: 34, drawH: 28,
          regionId: ri,
        });
        // Butterflies fluttering over garden flowers
        ambientCreatures.push({
          kind: 'butterfly',
          homeX: Math.round(cx - sideSign * (b.w * 0.60 + 44)),
          homeY: Math.round(cy + 26),
          radius: 48,
          speed: 38,
          phase: i * 3.1,
          color: i % 2 === 0 ? '#ffd54f' : '#f48fb1',
          regionId: ri,
        });
      }
    } else if (kind === 'bandit_camp') {
      clusters.push({ id: `dio_bandit_${b.id}`, regionId: ri, kind: 'bandit_camp', cx, cy, name: b.name });
      placedCenters.push({ x: cx, y: cy, r: 210 });
      // Crackling bandit campfire in front of camp
      campfires.push({ x: cx, y: Math.round(cy + b.h * 0.5 + 36), regionId: ri });
      // Surrounding dense ancient forest canopy ring so Bandit Camps feel deep inside perilous woods!
      addDetailSafe(ri, { x: cx - 78, y: cy + 44, drawW: 54, drawH: 42, sprite: 'prop_fallen_log', flipX: false, sway: false }, 36);
      addDetailSafe(ri, { x: cx + 78, y: cy + 38, drawW: 56, drawH: 48, sprite: 'prop_firewood_shed', flipX: true, sway: false }, 36);
      addDetailSafe(ri, { x: cx - 124, y: cy + 78, drawW: 56, drawH: 48, sprite: 'prop_mossy_bank_rock', flipX: false, sway: false }, 36);
      addDetailSafe(ri, { x: cx + 118, y: cy + 84, drawW: 54, drawH: 46, sprite: 'prop_bush_green', flipX: true, sway: true }, 36);
      const campTreeRing = [
        [-138, -48, 146, 'prop_banyan_giant'], [128, -42, 138, 'prop_tree_ancient'],
        [-215, 22, 134, 'prop_tree_ancient'], [-178, -112, 128, 'prop_tree_pine'],
        [205, 36, 136, 'prop_tree_pine'], [-156, 118, 124, 'prop_tree_ancient'],
        [152, 114, 128, 'prop_banyan_giant'], [18, -135, 138, 'prop_tree_ancient'],
      ];
      campTreeRing.forEach(([ox, oy, sz, spKey], ti) => {
        const finalSp = isSwamp ? 'prop_swamp_tree' : isDesert ? 'prop_cactus' : spKey;
        addPropSafe(ri, {
          x: cx + ox, y: cy + oy, r: 24, drawW: sz, drawH: Math.round(sz * 1.06),
          sprite: finalSp, flipX: ti % 2 === 1, kind: 'tree', sway: true, canFadeCanopy: true,
        }, 58);
      });
    } else if (kind === 'ancient_ruins') {
      clusters.push({ id: `dio_ruin_${b.id}`, regionId: ri, kind: 'ancient_ruins', cx, cy, name: b.name });
      placedCenters.push({ x: cx, y: cy, r: 210 });
      // Overgrown mossy ancient stone archway framing the ruin approach!
      addPropSafe(ri, {
        x: Math.round(cx), y: Math.round(cy + b.h * 0.5 + 58),
        r: 22, drawW: 112, drawH: 108, sprite: 'prop_ruin_stone_arch',
        flipX: false, kind: 'ruin_arch', sway: false,
      }, 48);
      addDetailSafe(ri, { x: cx - 82, y: cy + 20, drawW: 54, drawH: 46, sprite: 'prop_mossy_bank_rock', flipX: false, sway: false }, 34);
      addDetailSafe(ri, { x: cx + 84, y: cy + 24, drawW: 48, drawH: 64, sprite: 'prop_stele', flipX: false, sway: false }, 34);
      if (isDesert) {
        addDetailSafe(ri, { x: cx + 96, y: cy - 36, drawW: 72, drawH: 52, sprite: 'prop_ancient_bones', flipX: false, sway: false }, 34);
      }
    } else if (kind === 'ancient_shrine' || kind === 'pavilion') {
      clusters.push({ id: `dio_shrine_${b.id}`, regionId: ri, kind: 'sanctuary', cx, cy, name: b.name });
      placedCenters.push({ x: cx, y: cy, r: 190 });
      // Lantern pair + giant peach/willow tree + incense/flowers
      addDetailSafe(ri, { x: cx - 58, y: cy + b.h * 0.45 + 22, drawW: 38, drawH: 52, sprite: 'prop_stone_lantern', flipX: false, sway: false }, 30);
      addDetailSafe(ri, { x: cx + 58, y: cy + b.h * 0.45 + 22, drawW: 38, drawH: 52, sprite: 'prop_stone_lantern', flipX: true, sway: false }, 30);
      addPropSafe(ri, {
        x: cx + (i % 2 === 0 ? -96 : 96), y: cy - 34,
        r: 26, drawW: 152, drawH: 160,
        sprite: isSnow ? 'prop_snow_pine_giant' : (ri === 0 || ri === 4 ? 'prop_peach_giant' : 'prop_banyan_giant'),
        flipX: i % 2 === 1, kind: 'giant_tree', sway: true, canFadeCanopy: true,
        petalDrop: ri === 0 || ri === 4,
      }, 54);
      addDetailSafe(ri, { x: cx, y: cy + b.h * 0.5 + 32, drawW: 48, drawH: 48, sprite: 'prop_incense_burner', flipX: false, sway: false }, 32);
    }
  }

  // =========================================================================
  // 2. FISHING HAMLET & BOAT PIER CLUSTERS (Along Coastal Piers & River Bends)
  // =========================================================================
  for (let pi = 0; pi < coastalPiers.length; pi++) {
    const pier = coastalPiers[pi];
    const ri = pier.regionId;
    clusters.push({ id: `dio_harbor_${pier.id}`, regionId: ri, kind: 'harbor', cx: pier.x, cy: pier.y, name: pier.name });
    const dir = pier.flipX ? -1 : 1;
    // Moored wooden boat bobbing gently next to pier
    dioramaDetails.push({
      x: Math.round(pier.x - dir * 68),
      y: Math.round(pier.y + 38),
      drawW: 80, drawH: 54, sprite: 'prop_wooden_boat',
      flipX: pier.flipX, sway: false, onWater: true, bobbing: true, regionId: ri,
    });
    // Bamboo fish traps in shallow surf + mossy boulders on shore
    dioramaDetails.push({
      x: Math.round(pier.x - dir * 32),
      y: Math.round(pier.y - 44),
      drawW: 52, drawH: 46, sprite: 'prop_fish_trap',
      flipX: false, sway: false, onWater: true, regionId: ri,
    });
    addDetailSafe(ri, {
      x: Math.round(pier.x + dir * 74), y: Math.round(pier.y - 26),
      drawW: 56, drawH: 48, sprite: 'prop_mossy_bank_rock', flipX: false, sway: false,
    }, 32);
    // Fishing Hamlet hut + warm cooking smoke right inland from the pier!
    const rCenter = regions[ri];
    const inDx = (rCenter ? rCenter.safeCenterX : pier.x) - pier.x;
    const inDy = (rCenter ? rCenter.safeCenterY : pier.y) - pier.y;
    const inLen = Math.max(1, Math.hypot(inDx, inDy));
    const hutX = Math.round(pier.x + (inDx / inLen) * 230);
    const hutY = Math.round(pier.y + (inDy / inLen) * 230);
    if (evalMargin(ri, hutX, hutY) >= 160 && !isInWater(hutX, hutY, 24) && !isOnBridge(hutX, hutY, 80)) {
      dioramaProps.push({
        x: hutX, y: hutY, r: 34, drawW: 122, drawH: 94,
        sprite: ri === 8 ? 'prop_snow_cabin' : 'bldg_village_cottage',
        flipX: pier.flipX, kind: 'village_hut', sway: false, regionId: ri,
      });
      smokeEmitters.push({ x: hutX + 14, y: hutY - 34, regionId: ri });
      addDetailSafe(ri, {
        x: hutX - dir * 56, y: hutY + 26, drawW: 54, drawH: 48,
        sprite: 'prop_firewood_shed', flipX: !pier.flipX, sway: false,
      }, 36);
    }
    // Gliding coastal seabird circling over the harbor
    ambientCreatures.push({
      kind: 'bird',
      homeX: pier.x, homeY: pier.y,
      radius: 170, speed: 46, phase: pi * 1.9,
      regionId: ri,
    });
  }

  // =========================================================================
  // 3. HAND-CRAFTED LUSH FOREST GROVES, OASIS & SANCTUARY DIORAMAS IN EVERY SUB-BIOME
  //    Replaces sparse scattered trees with dense, multi-layered ecological clusters!
  // =========================================================================
  for (let si = 0; si < subBiomes.length; si++) {
    const sb = subBiomes[si];
    const ri = sb.regionId;
    const clusterTarget = sb.kind === 'dark_forest' ? 10 : sb.kind === 'flower_hill' ? 9 : 6;

    for (let k = 0; k < clusterTarget; k++) {
      const h1 = deterministicWorldHash(ri, si * 37 + k, 521, WORLD_SEED);
      const h2 = deterministicWorldHash(ri, si * 41 + k, 523, WORLD_SEED);
      const ang = h1 * Math.PI * 2;
      const rad = 320 + Math.sqrt(h2) * Math.min(sb.rx, sb.ry) * 0.78;
      const cx = Math.round(sb.cx + Math.cos(ang) * rad);
      const cy = Math.round(sb.cy + Math.sin(ang) * rad);

      if (!isSpaceClearForProp(ri, cx, cy, 110, false)) continue;
      if (placedCenters.some((pc) => Math.hypot(pc.x - cx, pc.y - cy) < pc.r + 160)) continue;
      placedCenters.push({ x: cx, y: cy, r: 165 });

      clusters.push({ id: `dio_eco_${sb.id}_${k}`, regionId: ri, kind: sb.kind, cx, cy, name: sb.name });

      if (sb.kind === 'dark_forest') {
        // Multi-layered dense ancient grove: 1 giant anchor banyan/ancient tree + 3-4 flanking tall trees
        // + fallen mossy log + mossy rocks + lush undergrowth ferns!
        addPropSafe(ri, {
          x: cx, y: cy, r: 28, drawW: 162, drawH: 170,
          sprite: k % 2 === 0 ? 'prop_banyan_giant' : 'prop_tree_ancient',
          flipX: k % 2 === 1, kind: 'giant_tree', sway: true, canFadeCanopy: true,
        }, 72);
        const offsets = [[-84, -46], [88, -38], [-72, 56], [80, 52]];
        offsets.forEach(([ox, oy], oi) => {
          addPropSafe(ri, {
            x: cx + ox, y: cy + oy, r: 22, drawW: 120 + (oi % 2) * 14, drawH: 130 + (oi % 2) * 14,
            sprite: oi % 2 === 0 ? 'prop_tree_ancient' : 'prop_tree_pine',
            flipX: oi % 2 === 1, kind: 'tree', sway: true, canFadeCanopy: true,
          }, 56);
        });
        addDetailSafe(ri, { x: cx - 32, y: cy + 68, drawW: 58, drawH: 44, sprite: 'prop_fallen_log', flipX: k % 2 === 0, sway: false }, 40);
        addDetailSafe(ri, { x: cx + 44, y: cy + 62, drawW: 56, drawH: 48, sprite: 'prop_mossy_bank_rock', flipX: true, sway: false }, 40);
        addDetailSafe(ri, { x: cx - 54, y: cy + 16, drawW: 52, drawH: 46, sprite: 'prop_bush_green', flipX: false, sway: true }, 40);
      } else if (sb.kind === 'flower_hill') {
        // Blooming Peach Blossom Grove + lush flower carpet + fluttering butterflies!
        addPropSafe(ri, {
          x: cx, y: cy, r: 26, drawW: 164, drawH: 172,
          sprite: 'prop_peach_giant', flipX: k % 2 === 1,
          kind: 'giant_tree', sway: true, canFadeCanopy: true, petalDrop: true,
        }, 68);
        for (let f = 0; f < 4; f++) {
          const fa = (f / 4) * Math.PI * 2 + 0.4;
          addDetailSafe(ri, {
            x: Math.round(cx + Math.cos(fa) * 68),
            y: Math.round(cy + 14 + Math.sin(fa) * 48),
            drawW: 58, drawH: 48,
            sprite: f % 2 === 0 ? 'prop_flower_meadow' : 'prop_flowers',
            flipX: f % 2 === 1, sway: true,
          }, 36);
        }
        ambientCreatures.push({
          kind: 'butterfly', homeX: cx, homeY: cy + 12, radius: 74, speed: 36,
          phase: k * 1.4 + si, color: k % 2 === 0 ? '#f48fb1' : '#ffe082', regionId: ri,
        });
      } else if (sb.kind === 'frozen_tundra' || sb.kind === 'snow_village') {
        addPropSafe(ri, {
          x: cx, y: cy, r: 26, drawW: 158, drawH: 172,
          sprite: 'prop_snow_pine_giant', flipX: k % 2 === 1,
          kind: 'giant_tree', sway: true, canFadeCanopy: true,
        }, 66);
        addPropSafe(ri, { x: cx - 76, y: cy + 28, r: 20, drawW: 112, drawH: 122, sprite: 'prop_tree_snow', flipX: false, kind: 'tree', sway: true, canFadeCanopy: true }, 52);
        addDetailSafe(ri, { x: cx + 64, y: cy + 36, drawW: 52, drawH: 44, sprite: 'prop_rock_cluster', flipX: true, sway: false }, 40);
      } else if (sb.kind === 'desert_oasis' || sb.kind === 'scorching_dunes') {
        const isOasis = sb.kind === 'desert_oasis';
        addPropSafe(ri, {
          x: cx, y: cy, r: 22, drawW: 126, drawH: 136,
          sprite: isOasis ? 'prop_palm' : 'prop_cactus',
          flipX: k % 2 === 1, kind: 'tree', sway: isOasis, canFadeCanopy: isOasis,
        }, 62);
        addDetailSafe(ri, {
          x: cx + 62, y: cy + 26, drawW: 68, drawH: 50,
          sprite: isOasis ? 'prop_flowers' : 'prop_ancient_bones', flipX: false, sway: isOasis,
        }, 40);
      } else if (sb.kind === 'toxic_swamp') {
        addPropSafe(ri, {
          x: cx, y: cy, r: 24, drawW: 138, drawH: 146,
          sprite: 'prop_swamp_tree', flipX: k % 2 === 1, kind: 'tree', sway: true, canFadeCanopy: true,
        }, 64);
        addDetailSafe(ri, { x: cx - 54, y: cy + 36, drawW: 56, drawH: 52, sprite: 'prop_reeds', flipX: false, sway: true }, 36);
        addDetailSafe(ri, { x: cx + 52, y: cy + 30, drawW: 56, drawH: 46, sprite: 'prop_mossy_bank_rock', flipX: true, sway: false }, 36);
      } else if (sb.kind === 'crystal_forest' || sb.kind === 'supernatural_sanctuary') {
        addPropSafe(ri, {
          x: cx, y: cy, r: 24, drawW: 128, drawH: 142,
          sprite: 'prop_spirit_crystal', flipX: k % 2 === 1, kind: 'crystal', sway: false,
        }, 64);
        addDetailSafe(ri, { x: cx - 56, y: cy + 28, drawW: 52, drawH: 48, sprite: 'prop_flowers', flipX: false, sway: true }, 36);
      } else {
        // Lush riverside / terraced bamboo & willow cluster
        addPropSafe(ri, {
          x: cx, y: cy, r: 24, drawW: 146, drawH: 154,
          sprite: sb.kind === 'bamboo_grove' ? 'prop_tree_bamboo' : 'prop_willow',
          flipX: k % 2 === 1, kind: 'giant_tree', sway: true, canFadeCanopy: true,
        }, 64);
        addDetailSafe(ri, { x: cx + 56, y: cy + 34, drawW: 54, drawH: 46, sprite: 'prop_mossy_bank_rock', flipX: false, sway: false }, 36);
      }
    }
  }

  // Add gliding river birds over major river bridges
  for (let bi = 0; bi < bridges.length; bi++) {
    const br = bridges[bi];
    ambientCreatures.push({
      kind: 'bird',
      homeX: br.x, homeY: br.y,
      radius: 145, speed: 42, phase: bi * 2.1,
      regionId: br.regionId,
    });
  }

  return { clusters, dioramaProps, dioramaDetails, ambientCreatures, smokeEmitters, campfires };
}

/**
 * Draw lightweight Ambient World Life (trotting village dogs, pecking chickens,
 * fluttering butterflies, soaring birds, rising warm chimney smoke & crackling campfires).
 * Strictly viewport-culled for rock-solid 60 FPS on PC & Mobile!
 */
export function drawAmbientWorldLife(ctx, assets, { ambientCreatures, smokeEmitters, campfires }, vLeft, vRight, vTop, vBottom, now, renderQueue) {
  // 1. Ground-level creatures (dogs & chickens) added into Y-Sort renderQueue!
  for (let i = 0; i < (ambientCreatures || []).length; i++) {
    const c = ambientCreatures[i];
    if (c.homeX + c.radius < vLeft - 60 || c.homeX - c.radius > vRight + 60 ||
        c.homeY + c.radius < vTop - 60 || c.homeY - c.radius > vBottom + 60) continue;

    if (c.kind === 'dog' || c.kind === 'chicken') {
      // Gentle figure-8 / pause cycle around courtyard home
      const cycle = now * (c.kind === 'dog' ? 0.55 : 0.42) + c.phase;
      const resting = Math.sin(cycle * 0.7) < -0.35;
      const t = resting ? Math.floor(cycle * 0.3) * 1.1 : cycle;
      const x = c.homeX + Math.cos(t) * c.radius * 0.68;
      const y = c.homeY + Math.sin(t * 1.5) * c.radius * 0.42;
      const vx = -Math.sin(t);
      const hop = resting ? 0 : Math.abs(Math.sin(now * (c.kind === 'dog' ? 7 : 9) + c.phase)) * 2.4;
      renderQueue.push({
        y: y + 10,
        draw: () => {
          ctx.fillStyle = 'rgba(0,0,0,0.24)';
          ctx.beginPath();
          ctx.ellipse(x, y + 10, c.drawW * 0.34, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          assets.drawSprite(ctx, c.sprite, x, y - hop, c.drawW, c.drawH, vx < 0, () => {
            ctx.fillStyle = c.kind === 'dog' ? '#d99a3b' : '#f5d79b';
            ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
          });
        },
      });
    } else if (c.kind === 'butterfly') {
      const t = now * 1.8 + c.phase;
      const bx = c.homeX + Math.cos(t) * c.radius * 0.72 + Math.sin(t * 2.3) * 14;
      const by = c.homeY + Math.sin(t * 1.3) * c.radius * 0.45 - 12;
      const flap = Math.abs(Math.sin(now * 16 + c.phase));
      renderQueue.push({
        y: by + 40,
        draw: () => {
          ctx.save();
          ctx.translate(bx, by);
          ctx.fillStyle = c.color || '#ffd54f';
          ctx.beginPath();
          ctx.ellipse(-2.5, 0, 3.2 * flap + 0.8, 2.2, -0.3, 0, Math.PI * 2);
          ctx.ellipse(2.5, 0, 3.2 * flap + 0.8, 2.2, 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    } else if (c.kind === 'bird') {
      const t = now * 0.45 + c.phase;
      const bx = c.homeX + Math.cos(t) * c.radius;
      const by = c.homeY + Math.sin(t) * c.radius * 0.62 - 65;
      const flap = Math.sin(now * 8.5 + c.phase) * 5;
      // Soft ground shadow far beneath soaring bird
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.beginPath();
      ctx.ellipse(bx + 14, by + 76, 8, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      renderQueue.push({
        y: by + 900, // Soar cleanly above trees & roofs
        draw: () => {
          ctx.save();
          ctx.translate(bx, by);
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-8, flap);
          ctx.quadraticCurveTo(-3, -4, 0, 0);
          ctx.quadraticCurveTo(3, -4, 8, flap);
          ctx.stroke();
          ctx.restore();
        },
      });
    }
  }

  // 2. Soft warm cooking smoke wisps rising from cottage chimneys!
  for (let i = 0; i < (smokeEmitters || []).length; i++) {
    const sm = smokeEmitters[i];
    if (sm.x < vLeft - 80 || sm.x > vRight + 80 || sm.y < vTop - 120 || sm.y > vBottom + 80) continue;
    renderQueue.push({
      y: sm.y + 400,
      draw: () => {
        ctx.save();
        for (let k = 0; k < 4; k++) {
          const p = ((now * 0.32 + i * 0.37 + k * 0.25) % 1);
          const sx = sm.x + Math.sin(now * 1.4 + k * 2 + i) * (5 + p * 14) + p * 10;
          const sy = sm.y - p * 54;
          const sr = 5 + p * 12;
          const alpha = Math.sin(p * Math.PI) * 0.28;
          ctx.fillStyle = `rgba(242, 240, 232, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      },
    });
  }

  // 3. Crackling animated Campfires at Bandit Camps & Snow Villages!
  for (let i = 0; i < (campfires || []).length; i++) {
    const cf = campfires[i];
    if (cf.x < vLeft - 90 || cf.x > vRight + 90 || cf.y < vTop - 90 || cf.y > vBottom + 90) continue;
    renderQueue.push({
      y: cf.y + 10,
      draw: () => {
        ctx.save();
        const flick = 0.88 + 0.16 * Math.sin(now * 14 + i * 3);
        const glow = ctx.createRadialGradient(cf.x, cf.y, 4, cf.x, cf.y, 64 * flick);
        glow.addColorStop(0, 'rgba(255, 196, 72, 0.55)');
        glow.addColorStop(0.55, 'rgba(255, 112, 34, 0.22)');
        glow.addColorStop(1, 'rgba(255, 80, 20, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cf.x, cf.y, 64 * flick, 0, Math.PI * 2);
        ctx.fill();
        // Crossed firewood logs
        ctx.strokeStyle = '#5d3a1a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(cf.x - 11, cf.y + 5); ctx.lineTo(cf.x + 11, cf.y - 3);
        ctx.moveTo(cf.x - 10, cf.y - 3); ctx.lineTo(cf.x + 10, cf.y + 5);
        ctx.stroke();
        // Dancing orange/gold flame core
        ctx.fillStyle = '#ff6d00';
        ctx.beginPath();
        ctx.ellipse(cf.x, cf.y - 6, 8 * flick, 13 * flick, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff176';
        ctx.beginPath();
        ctx.ellipse(cf.x, cf.y - 4, 4.5 * flick, 7.5 * flick, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      },
    });
  }
}
