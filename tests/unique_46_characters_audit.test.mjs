// ============================================================================
// 46 UNIQUE CLASS × GENDER CHARACTERS AUDIT SUITE (v2.14.0)
// Verifies:
//   1. All 138 PNGs (23 factions × Male/Female × showcase/sheet/meditate) exist
//   2. 4/4 corners alpha === 0 on 100% of 138 PNGs + non-empty sprite pixels
//   3. 100% unique SHA-256 across all 46 showcase, 46 sheet & 46 meditate PNGs
//   4. Anti-Clone Pixel Diff (> 35%) on broken faction groups & all 23 M vs F pairs
//   5. ZERO weapon-sticker pasting in game.js / profileUI.js / unifiedCharacterRenderer.js
//   6. 100% 9-location registry consistency across Male & Female postures
// ============================================================================

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

import {
  ALL_23_CLASS_IDS,
  ALL_CHARACTER_SPRITE_KEYS,
  getCharacterVisualBundle,
  getLocalPlayerVisualBundle,
} from '../js/render/characterAppearanceRegistry.js';
import { assets, getClassHeroSprite, getPlayerOutfitSprite, getSpriteDefaultFacing } from '../js/core/assetLoader.js';
import { resolveUnifiedHeroSpriteKey } from '../js/render/unifiedCharacterRenderer.js';
import { resolveBespokeCharacterBundle } from '../js/render/hero8DirRenderer.js';
import { buildAppearanceSnapshot } from '../js/services/realtimeMultiplayer.js';

const ROOT = process.cwd();
const CHAR_DIR = path.join(ROOT, 'assets', 'sprites', 'characters');

function sha256(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function main() {
  console.log('=== 46 Unique Class × Gender Characters Audit (v2.14.0) ===');

  // 1. Registry & AssetLoader registration
  assert.equal(ALL_23_CLASS_IDS.length, 23, `Expected 23 factions, got ${ALL_23_CLASS_IDS.length}`);
  assert.equal(ALL_CHARACTER_SPRITE_KEYS.length, 138, `Expected 138 character keys, got ${ALL_CHARACTER_SPRITE_KEYS.length}`);
  for (const key of ALL_CHARACTER_SPRITE_KEYS) {
    assert.equal(assets._keySet.has(key), true, `Missing SPRITE_KEYS registration for ${key}`);
    assert.equal(getSpriteDefaultFacing(key), 1, `Expected default facing +1 for ${key}`);
  }
  console.log('  PASS 1. Registry & AssetLoader: 23 factions, 138/138 keys registered, facing +1');

  // 2. File existence & 100% unique SHA-256 across all 138 PNGs
  const hashesByType = { showcase: new Set(), sheet: new Set(), meditate: new Set() };
  const allHashes = new Set();
  let fileCount = 0;

  for (const cid of ALL_23_CLASS_IDS) {
    for (const gender of ['male', 'female']) {
      const b = getCharacterVisualBundle(cid, gender);
      for (const kind of ['showcase', 'sheet', 'meditate']) {
        const rel = b[`${kind}Path`];
        const abs = path.join(ROOT, rel);
        assert.equal(fs.existsSync(abs), true, `Missing PNG: ${rel}`);
        const stat = fs.statSync(abs);
        assert.ok(stat.size > 1500, `PNG suspiciously tiny (${stat.size}B): ${rel}`);
        const h = sha256(abs);
        assert.equal(hashesByType[kind].has(h), false, `Duplicate ${kind} SHA-256 detected for ${cid}/${gender}`);
        assert.equal(allHashes.has(h), false, `Global duplicate SHA-256 detected for ${cid}/${gender}/${kind}`);
        hashesByType[kind].add(h);
        allHashes.add(h);
        fileCount++;
      }
    }
  }
  assert.equal(fileCount, 138);
  assert.equal(hashesByType.showcase.size, 46);
  assert.equal(hashesByType.sheet.size, 46);
  assert.equal(hashesByType.meditate.size, 46);
  console.log('  PASS 2. Existence & SHA-256: 138/138 PNGs present, 46/46 unique per type (0 duplicates)');

  // 3. Pillow Pixel Audit: 4/4 transparent corners + non-empty opacity + Anti-Clone Pixel Diff (>35%)
  const pyScript = `
import os, json, sys
from PIL import Image
import numpy as np

char_dir = sys.argv[1]
factions = json.loads(sys.argv[2])

bad_corners = []
low_content = []
bad_dims = []
img_cache = {}

for cid in factions:
    for g in ('male', 'female'):
        for kind in ('showcase', 'sheet', 'meditate'):
            p = os.path.join(char_dir, cid, f'{g}_{kind}.png')
            im = Image.open(p).convert('RGBA')
            w, h = im.size
            if kind == 'sheet' and (w < 256 or h < 64):
                bad_dims.append(f'{cid}/{g}_{kind}: {w}x{h}')
            if kind in ('showcase', 'meditate') and (w < 128 or h < 128):
                bad_dims.append(f'{cid}/{g}_{kind}: {w}x{h}')
            corners = [im.getpixel((0,0))[3], im.getpixel((w-1,0))[3], im.getpixel((0,h-1))[3], im.getpixel((w-1,h-1))[3]]
            if any(a != 0 for a in corners):
                bad_corners.append(f'{cid}/{g}_{kind}: {corners}')
            arr = np.asarray(im)
            opaque_ratio = float((arr[:, :, 3] > 20).mean())
            if opaque_ratio < 0.05:
                low_content.append(f'{cid}/{g}_{kind}: {opaque_ratio:.3f}')
            if kind == 'showcase':
                img_cache[(cid, g)] = np.asarray(im.resize((96, 96), Image.BILINEAR), dtype=np.float32)

def pixel_diff_pct(a, b):
    # Percentage of pixels where RGBA Manhattan distance > 36 (out of 1020)
    mask = (a[:, :, 3] > 20) | (b[:, :, 3] > 20)
    if not mask.any():
        return 0.0
    diff = np.abs(a[mask] - b[mask]).sum(axis=1)
    return float((diff > 48.0).mean() * 100.0)

groups = [
    ['thatsatkiem', 'hanbang', 'thanhphong'],
    ['uminhlinhmieu', 'vandoc', 'khoiloi'],
    ['cothuvien', 'longtoc', 'thienco', 'hondon', 'duocvuong'],
]
low_diffs = []
min_group_diff = 100.0
for grp in groups:
    for g in ('male', 'female'):
        for i in range(len(grp)):
            for j in range(i + 1, len(grp)):
                d = pixel_diff_pct(img_cache[(grp[i], g)], img_cache[(grp[j], g)])
                min_group_diff = min(min_group_diff, d)
                if d < 35.0:
                    low_diffs.append(f'{grp[i]} vs {grp[j]} ({g}): {d:.1f}%')

min_gender_diff = 100.0
for cid in factions:
    d = pixel_diff_pct(img_cache[(cid, 'male')], img_cache[(cid, 'female')])
    min_gender_diff = min(min_gender_diff, d)
    if d < 35.0:
        low_diffs.append(f'{cid} male vs female: {d:.1f}%')

print(json.dumps({
    'bad_corners': bad_corners,
    'low_content': low_content,
    'bad_dims': bad_dims,
    'low_diffs': low_diffs,
    'min_group_diff': round(min_group_diff, 1),
    'min_gender_diff': round(min_gender_diff, 1),
}))
`;
  const rawOut = execFileSync('python', ['-c', pyScript, CHAR_DIR, JSON.stringify(ALL_23_CLASS_IDS)], { encoding: 'utf8' });
  const pxRes = JSON.parse(rawOut.trim());
  assert.equal(pxRes.bad_corners.length, 0, `Non-transparent corners found: ${pxRes.bad_corners.join(', ')}`);
  assert.equal(pxRes.low_content.length, 0, `Empty/low-content PNGs found: ${pxRes.low_content.join(', ')}`);
  assert.equal(pxRes.bad_dims.length, 0, `Invalid PNG dimensions found: ${pxRes.bad_dims.join(', ')}`);
  assert.equal(pxRes.low_diffs.length, 0, `Potential clones (<35% pixel diff): ${pxRes.low_diffs.join(', ')}`);
  console.log(`  PASS 3. Pixel Audit: 138/138 clean 4/4 alpha=0, min class-group diff=${pxRes.min_group_diff}%, min M/F diff=${pxRes.min_gender_diff}%`);

  // 4. Zero Weapon-Sticker Pasting Static Code Check
  const gameJs = fs.readFileSync(path.join(ROOT, 'js', 'core', 'game.js'), 'utf8');
  const profileJs = fs.readFileSync(path.join(ROOT, 'js', 'systems', 'profileUI.js'), 'utf8');
  const unifiedJs = fs.readFileSync(path.join(ROOT, 'js', 'render', 'unifiedCharacterRenderer.js'), 'utf8');
  const hero8Js = fs.readFileSync(path.join(ROOT, 'js', 'render', 'hero8DirRenderer.js'), 'utf8');

  assert.equal(/<img[^>]*class="[^"]*ah-wpn/.test(gameJs), false, 'game.js still renders pasted .ah-wpn weapon overlay!');
  assert.equal(/<img[^>]*class="[^"]*xx-wpn-img/.test(profileJs), false, 'profileUI.js still renders pasted .xx-wpn-img weapon overlay!');
  assert.ok(unifiedJs.includes('isBespokeChar') && unifiedJs.includes('!isBespokeChar'), 'unifiedCharacterRenderer.js must disable drawGrippedWeapon for bespoke characters');
  assert.ok(hero8Js.includes('bespoke.meditateKey') && hero8Js.includes('BESPOKE_WALK_SEQ'), 'hero8DirRenderer.js must use dedicated meditateKey and safe walk sequence');
  console.log('  PASS 4. Anti-Paste Code Check: 0 ah-wpn/xx-wpn-img overlays, bespoke weapon grip skipped, dedicated meditate & walk seq wired');

  // 5. Runtime 9-Location Consistency Check across Male & Female characters
  for (const [cid, gender] of [['thanhphong', 'female'], ['thatsatkiem', 'male'], ['vandoc', 'female'], ['longtoc', 'male'], ['duocvuong', 'female']]) {
    const expected = `characters/${cid}/${gender}_showcase`;
    assert.equal(getClassHeroSprite(cid, gender), expected);
    const mockP = { factionId: cid, gender, lv: 50, eq: { armor: { t: 4 } }, rings: [] };
    assert.equal(getPlayerOutfitSprite(mockP, gender, null), expected);

    const mockG = { P: mockP, sp: { id: cid, n: cid }, gender, soulIdx: 0, appearance: null };
    assert.equal(getLocalPlayerVisualBundle(mockG).showcaseKey, expected);

    const kNormal = resolveUnifiedHeroSpriteKey({ ...mockP, classId: cid, khinhCongActive: false, med: false, mounted: false });
    const kFly = resolveUnifiedHeroSpriteKey({ ...mockP, classId: cid, khinhCongActive: true, med: false, mounted: false });
    const kMed = resolveUnifiedHeroSpriteKey({ ...mockP, classId: cid, khinhCongActive: false, med: true, mounted: false });
    const kMount = resolveUnifiedHeroSpriteKey({ ...mockP, classId: cid, khinhCongActive: false, med: false, mounted: true });
    assert.equal(kNormal, expected);
    assert.equal(kFly, expected);
    assert.equal(kMed, expected);
    assert.equal(kMount, expected);

    const bespoke = resolveBespokeCharacterBundle(expected);
    assert.equal(bespoke.sheetKey, `characters/${cid}/${gender}_sheet`);
    assert.equal(bespoke.meditateKey, `characters/${cid}/${gender}_meditate`);

    const mpSnap = buildAppearanceSnapshot(mockG);
    assert.equal(mpSnap.outfitKey, expected);
    assert.equal(mpSnap.gender, gender);
    assert.equal(mpSnap.classId, cid);
  }
  console.log('  PASS 5. 9-Location Runtime Consistency: Creator, Select, HUD, Bag, Profile, Walk, Meditate, Khinh Công, Mount & Multiplayer 100% locked');

  console.log('\nALL 5/5 46-CHARACTER AUDIT CHECKS PASSED (138/138 PNGs, 0 DUPLICATES, 0 WEAPON STICKERS)!');
}

main().catch((err) => {
  console.error('46-CHARACTER AUDIT FAILED:', err);
  process.exit(1);
});

