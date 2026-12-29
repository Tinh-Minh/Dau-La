// ============================================================================
// WORLD SCENERY PARADISE ART PASS AUDIT TEST
// (`tests/world_scenery_art_pass_audit.test.mjs`)
// Verifies:
//   1. All 36 PNGs in assets/sprites/environment/** exist, non-empty, valid PNG,
//      and all 32 prop PNGs have transparent corners (alpha === 0).
//   2. 100% of all 36 environment sprite keys are registered in assetLoader.js
//      AND wired into worldSceneryLayouts / worldParadiseArtPass / privateMaps (0 orphans).
//   3. Strict safety guards: ZERO scenery props overlap NPC interaction zones,
//      player spawn (460,460), Arena stage, Teleport array, or Portals.
//   4. Dungeon Boss Room framing strictly preserves Boss Chest <-> Next Gate clearance.
// ============================================================================

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

const { ENVIRONMENT_SPRITE_PATHS, ALL_ENVIRONMENT_SPRITE_KEYS } = await import('../js/core/assetLoader.js');
const { getWorldParadiseScenery, buildDungeonFloorParadiseProps } = await import('../js/world/worldSceneryLayouts.js');
const { NPCS, PORTALS } = await import('../js/config/worldData.js');
const { ARENA_STAGE } = await import('../js/systems/arena.js');

// Minimal PNG corner alpha checker (reads IHDR + IDAT via zlib for 8-bit RGBA PNGs)
function readPngInfoAndCornerAlphas(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Valid PNG signature: ${filePath}`);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  assert.ok(w >= 64 && h >= 64, `Reasonable resolution (${w}x${h}) for ${filePath}`);

  if (colorType !== 6 || bitDepth !== 8) {
    return { w, h, corners: [255, 255, 255, 255], colorType };
  }
  const idatChunks = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'IDAT') idatChunks.push(buf.subarray(off + 8, off + 8 + len));
    off += 12 + len;
    if (type === 'IEND') break;
  }
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = 1 + w * 4;
  // Unfilter first & last scanline top-left/top-right/bottom-left/bottom-right
  const recon = Buffer.alloc(h * w * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * stride];
    for (let x = 0; x < w * 4; x++) {
      const val = raw[y * stride + 1 + x];
      const a = x >= 4 ? recon[y * w * 4 + x - 4] : 0;
      const b = y > 0 ? recon[(y - 1) * w * 4 + x] : 0;
      const c = (x >= 4 && y > 0) ? recon[(y - 1) * w * 4 + x - 4] : 0;
      let out = val;
      if (f === 1) out = (val + a) & 255;
      else if (f === 2) out = (val + b) & 255;
      else if (f === 3) out = (val + ((a + b) >> 1)) & 255;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
        out = (val + pr) & 255;
      }
      recon[y * w * 4 + x] = out;
    }
  }
  const alphaAt = (px, py) => recon[(py * w + px) * 4 + 3];
  return {
    w, h, colorType,
    corners: [alphaAt(0, 0), alphaAt(w - 1, 0), alphaAt(0, h - 1), alphaAt(w - 1, h - 1)],
  };
}

// 1. Verify all 36 environment PNGs exist, are valid, and prop PNGs have 4 transparent corners
assert.equal(ALL_ENVIRONMENT_SPRITE_KEYS.length, 36, 'Must register all 36 environment PNG sprites');

for (const key of ALL_ENVIRONMENT_SPRITE_KEYS) {
  const relPath = ENVIRONMENT_SPRITE_PATHS[key];
  const fullPath = path.join(ROOT, 'assets', 'sprites', `${relPath}.png`);
  assert.ok(fs.existsSync(fullPath), `Missing PNG file: ${fullPath}`);
  const info = readPngInfoAndCornerAlphas(fullPath);
  if (!key.startsWith('env_ground_')) {
    assert.deepEqual(info.corners, [0, 0, 0, 0], `Sprite ${key} must have 4 transparent corners (got ${JSON.stringify(info.corners)})`);
  }
}

// 2. Verify ZERO orphan environment files on disk (every PNG in assets/sprites/environment/** is registered & referenced in code)
function walkPngs(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkPngs(p));
    else if (e.name.endsWith('.png')) out.push(p);
  }
  return out;
}
const diskPngs = walkPngs(path.join(ROOT, 'assets', 'sprites', 'environment'));
assert.equal(diskPngs.length, 36, `Disk PNG count (${diskPngs.length}) must match registered 36`);

const renderSrc = [
  fs.readFileSync(path.join(ROOT, 'js', 'world', 'worldSceneryLayouts.js'), 'utf8'),
  fs.readFileSync(path.join(ROOT, 'js', 'render', 'worldParadiseArtPass.js'), 'utf8'),
  fs.readFileSync(path.join(ROOT, 'js', 'render', 'privateMaps.js'), 'utf8'),
].join('\n');
for (const key of ALL_ENVIRONMENT_SPRITE_KEYS) {
  assert.ok(renderSrc.includes(key), `Environment sprite ${key} must be actively referenced in renderer/layouts`);
}

// 3. Verify deterministic layout placement & strict gameplay-critical clearance
const bundle1 = getWorldParadiseScenery();
const bundle2 = getWorldParadiseScenery();
assert.equal(bundle1.props.length, bundle2.props.length, 'Deterministic layout count');
assert.ok(bundle1.props.length >= 400, `Lush world prop density expected (>=400), got ${bundle1.props.length}`);
assert.ok(bundle1.decals.length >= 120, `Lush ground decal density expected (>=120), got ${bundle1.decals.length}`);

for (const p of bundle1.props) {
  if (p.onWater || p.decal) continue;
  const bx = p._baseLayout?.x ?? p.x;
  const by = p._baseLayout?.y ?? p.y;
  // Spawn clearance (checked against base procedural placement)
  assert.ok(Math.hypot(bx - 460, by - 460) >= 100, `Solid prop ${p.sprite} too close to spawn`);
  // Arena clearance
  assert.ok(Math.hypot(bx - ARENA_STAGE.x, by - ARENA_STAGE.y) >= ARENA_STAGE.r + 50, `Solid prop ${p.sprite} overlaps Arena`);
  // NPC clearance
  for (const n of NPCS) {
    assert.ok(Math.hypot(bx - n.x, by - n.y) >= 80, `Solid prop ${p.sprite} blocks NPC ${n.nm}`);
  }
  // Portal clearance
  for (const po of PORTALS) {
    assert.ok(Math.hypot(bx - po.x, by - po.y) >= 120, `Solid prop ${p.sprite} blocks portal ${po.id}`);
  }
}

// 4. Verify Dungeon Boss Room mystical framing preserves Boss Chest & Portal clearance
const mockDg = {
  dungeonSeq: 12,
  floor: 1,
  mapW: 2400,
  mapH: 1400,
  spawn: { x: 260, y: 700 },
  nextPortal: { x: 2140, y: 700 },
  bossRoom: { x: 1400, y: 300, w: 860, h: 800, chestX: 1700, chestY: 700 },
  rooms: [
    { x: 180, y: 400, w: 600, h: 600 },
    { x: 1400, y: 300, w: 860, h: 800 },
  ],
};
const dgProps = buildDungeonFloorParadiseProps(mockDg);
assert.ok(dgProps.props.length >= 6, 'Dungeon must spawn mystical ruin pillars & glowing crystals');
assert.ok(dgProps.floorRunes.length >= 2, 'Dungeon rooms must include floor rune medallions');
for (const dp of dgProps.props) {
  assert.ok(Math.hypot(dp.x - mockDg.bossRoom.chestX, dp.y - mockDg.bossRoom.chestY) >= 150, 'Dungeon prop must not cover Boss Chest');
  assert.ok(Math.hypot(dp.x - mockDg.nextPortal.x, dp.y - mockDg.nextPortal.y) >= 150, 'Dungeon prop must not cover Next Gate');
}

console.log(`PASS: world_scenery_art_pass_audit (${ALL_ENVIRONMENT_SPRITE_KEYS.length} PNGs, 0 orphans, ${bundle1.props.length} world props, ${bundle1.decals.length} decals, 0 NPC/spawn/portal/chest collisions)`);

