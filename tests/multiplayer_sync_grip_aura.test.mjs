// Comprehensive Unit & Contract Audit for v2.7.0:
//   1. 100% ALL 23 Classes x 7 Weapon Types x 8 Directions x 3 States Weapon Grip Audit
//   2. Centered 2.5D Spirit Rings (offsetX === 0, Back/Front Arcs) & Ultra Instinct Realm Aura
//   3. Full Multiplayer Visual Sync (Appearance, Skill VFX, Companions, Open-World Sects) & Visibility Prefs
// Run: node tests/multiplayer_sync_grip_aura.test.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { FACTIONS } from '../js/config/factions.js';
import { WEAPON_TYPES, makeItem } from '../js/config/items.js';
import { WEAPON_GRIP_REGISTRY, WEAPON_HILT_PIVOTS, resolveWeaponGripTransform } from '../js/render/weaponGripSystem.js';
import {
  DEFAULT_VISIBILITY_PREFS,
  SPIRIT_RING_PERSPECTIVE_RATIO,
  normalizeVisibilityPrefs,
  areAllVisibilityHidden,
  getCultivationAuraProfile,
  computeSpiritRingGeometry,
} from '../js/render/cultivationAuraSystem.js';
import { formatCharacterOverheadLabel } from '../js/render/unifiedCharacterRenderer.js';
import {
  buildAppearanceSnapshot,
  processRealtimeBroadcast,
  getVisibleRemotePlayers,
  getVisibleRemoteCompanions,
} from '../js/services/realtimeMultiplayer.js';
import { computeEnvelopeDigest } from '../js/services/antiCheat.js';
import { buildSavePayload } from '../js/core/saveSystem.js';
import { createPlayer } from '../js/entities/player.js';
import { getOpenWorldSectById, clearOpenWorldSectsCache } from '../js/systems/openWorldSect.js';

const ROOT = process.cwd();
let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS ${name}`);
}

console.log('=== v2.7.0 Audit: 100% Class Weapon Grip, Ultra Instinct Aura & Multiplayer Visual Sync ===');

// 1. 100% ALL 23 CLASSES x 7 WEAPON TYPES x 8 DIRECTIONS x 3 STATES = 3,864 COMBINATIONS
test('100% ALL 23 Factions x 7 Weapon Types x 8 Dirs x 3 States have valid handSocket & hiltPivot (0 NaN)', () => {
  assert.equal(FACTIONS.length, 23, 'Expected 23 factions');
  assert.equal(WEAPON_TYPES.length, 7, 'Expected 7 weapon types');
  let checked = 0;

  for (const fac of FACTIONS) {
    const entry = WEAPON_GRIP_REGISTRY[fac.id];
    assert.ok(entry, `Missing WEAPON_GRIP_REGISTRY entry for class: ${fac.id}`);
    for (const wt of WEAPON_TYPES) {
      assert.ok(WEAPON_HILT_PIVOTS[wt], `Missing hilt pivot for weaponType: ${wt}`);
      const wCfg = entry.byWeapon[wt];
      assert.ok(wCfg, `Missing ${fac.id}.${wt}`);
      assert.equal(wCfg.dirs.length, 8);
      for (let d = 0; d < 8; d++) {
        for (const st of ['idle', 'run', 'attack']) {
          const tr = resolveWeaponGripTransform({
            classId: fac.id,
            weaponType: wt,
            dir8: d,
            animState: st,
            attacking: st === 'attack',
            animProgress: st === 'attack' ? 0.5 : 0,
            x: 500,
            feetY: 600,
          });
          assert.ok(Number.isFinite(tr.hx) && Number.isFinite(tr.hy), `NaN handSocket on ${fac.id}/${wt}/d${d}/${st}`);
          assert.ok(Number.isFinite(tr.angle) && Number.isFinite(tr.drawW) && Number.isFinite(tr.drawH));
          assert.ok(tr.hiltPivot.hiltX >= 0 && tr.hiltPivot.hiltX <= 1);
          assert.ok(tr.hiltPivot.hiltY >= 0 && tr.hiltPivot.hiltY <= 1);
          if (d === 4) assert.equal(tr.zOrder, 'behind', `North dir8=4 must render weapon behind torso (${fac.id}/${wt})`);
          else assert.equal(tr.zOrder, 'front', `dir8=${d} must render weapon in front (${fac.id}/${wt})`);
          checked += 1;
        }
      }
    }
  }
  assert.equal(checked, 23 * 7 * 8 * 3);
  console.log(`    -> Audited ${checked} Class x Weapon x Dir8 x State grip transforms (0 missing, 0 NaN)`);
});

// 2. Centered 2.5D Spirit Rings & Zero Old Dashed Yellow Aura / '+' Crosses
test('Spirit Rings are strictly centered (offsetX === 0, ry = 0.34*rx) & old dashed aura/crosses are removed', () => {
  for (let i = 0; i < 7; i++) {
    const g = computeSpiritRingGeometry(320, 480, i, 1.25, 1.0);
    assert.equal(g.cx, 320, `Ring ${i} must have exact offsetX === 0`);
    assert.equal(g.ry, +(g.rx * SPIRIT_RING_PERSPECTIVE_RATIO).toFixed(2));
    assert.ok(g.cy < 480, 'Spirit ring must wrap above boot baseline');
  }

  const rendSrc = fs.readFileSync(path.join(ROOT, 'js/render/renderer.js'), 'utf8');
  assert.ok(!rendSrc.includes("setLineDash(tier === 4 ? [8, 4] : [5, 5])"), 'Old dashed yellow circle aura must be deleted');
  assert.ok(!rendSrc.includes('4-point star sparkle'), 'Old floating + cross sparkle hack must be deleted');
});

// 3. Refined Rising Streaks & Floating Sparks Aura Progression across Realms & Layers 1..9 (ZERO oval haze / ZERO solid flames!)
test('Refined Rising Streaks Aura differentiates all 7 realm bands, scales Layer 1..9 & has ZERO oval haze or solid flame blocks', () => {
  const lk1 = getCultivationAuraProfile(1, false);
  const lk9 = getCultivationAuraProfile(9, false);
  const tc = getCultivationAuraProfile(12, false);
  const kd = getCultivationAuraProfile(22, false);
  const na = getCultivationAuraProfile(31, false);
  const ht = getCultivationAuraProfile(42, false);
  const dt = getCultivationAuraProfile(68, false);
  const dk = getCultivationAuraProfile(80, false); // Độ Kiếp Kỳ tầng 8!
  const god = getCultivationAuraProfile(108, true);

  const keys = new Set([lk1.key, tc.key, kd.key, na.key, ht.key, dt.key, dk.key]);
  assert.equal(keys.size, 7, 'Must have 7 distinct visual realm aura bands');
  assert.equal(lk1.hasEnvelopeGlow, false);
  assert.equal(dk.hasEnvelopeGlow, false, 'Do Kiep must have ZERO oval envelope glow');
  assert.equal(dk.hasSolidFlameMass, false, 'Do Kiep must have ZERO dense flame polygon mass');
  assert.ok(dk.maxWidth <= 2.2 && dk.minWidth >= 1.0, 'Streaks must be strictly 1.0px - 2.2px thin');
  assert.ok(lk9.intensity > lk1.intensity && lk9.heightPx > lk1.heightPx, 'Layer 9 must be stronger than Layer 1');
  assert.ok(god.wispCount > kd.wispCount && god.heightPx > tc.heightPx, 'Higher realms must have denser & taller streaks');

  // Static audit on cultivationAuraSystem.js: ZERO createRadialGradient & ZERO quadraticCurveTo flame blobs!
  const auraSrc = fs.readFileSync(path.join(ROOT, 'js/render/cultivationAuraSystem.js'), 'utf8');
  assert.ok(!auraSrc.includes('createRadialGradient'), 'Giant oval radialGradient must be 100% removed');
  assert.ok(!auraSrc.includes('quadraticCurveTo'), 'Dense polygon flame mass must be 100% removed');
});

// 4. Full Multiplayer Visual Sync (Appearance, Skill VFX, Companions, Open-World Sects) & Visibility Prefs
test('Multiplayer broadcast syncs Appearance, Skill VFX, Companions, Sects & Visibility Toggles from A -> B', () => {
  clearOpenWorldSectsCache();
  const playerA = createPlayer(3, 'Kiếm Thần A', 'male');
  playerA.lv = 78;
  playerA.x = 1800;
  playerA.y = 1800;
  playerA.eq.armor = makeItem(4, 'armor');
  playerA.eq.weapon = makeItem(5, 'weapon');
  playerA.eq.weapon.enh = 10;
  playerA.rings = [{ tier: 3, age: 50000 }, { tier: 4, age: 120000 }];
  playerA.visibilityPrefs = { showRealm: false, showSpiritRings: false, showAura: false, showLevel: false };

  const GA = {
    user: { id: 'user_a_test', displayName: 'Kiếm Thần A' },
    soulIdx: 3,
    sp: FACTIONS[3],
    gender: 'male',
    P: playerA,
    cam: { zoom: 1, targetZoom: 1 },
    retinue: [{ id: 'disc_1', kind: 'disciple', templateId: 'disciple_tpl_007', sprite: 'disciple_heaven', nm: 'Lý Tiêu Dao', lv: 45, x: 1840, y: 1820, dir8: 2, animState: 'run' }],
    companions: [],
  };

  // Verify Cloud Save persists visibilityPrefs cleanly
  const saved = buildSavePayload(GA);
  assert.deepEqual(saved.playerRuntimeState.visibilityPrefs, {
    showRealm: false, showSpiritRings: false, showAura: false, showLevel: false,
  });
  assert.equal(areAllVisibilityHidden(saved.playerRuntimeState.visibilityPrefs), true);

  // Verify Overhead Nameplate honors showRealm & showLevel
  assert.equal(
    formatCharacterOverheadLabel({ name: 'Kiếm Thần A', lv: 78, visibilityPrefs: playerA.visibilityPrefs }),
    'Kiếm Thần A'
  );
  assert.ok(
    formatCharacterOverheadLabel({ name: 'Kiếm Thần A', lv: 78, visibilityPrefs: DEFAULT_VISIBILITY_PREFS }).includes('Lv.78')
  );

  // Simulate receiving A's packets on Player B's client
  const GB = {
    user: { id: 'user_b_test', displayName: 'Đạo Hữu B' },
    P: createPlayer(0, 'Đạo Hữu B', 'female'),
    remotePlayers: new Map(),
    FX: [],
    compactAllyFx: false,
    say: () => { },
  };

  const snapA = buildAppearanceSnapshot(GA);
  assert.equal(snapA.classId, 'thatsatkiem');
  assert.equal(snapA.outfitKey, 'outfit_male_tier5');
  assert.equal(snapA.weaponEnh, 10);
  assert.equal(snapA.visibilityPrefs.showAura, false);

  const sendSigned = (evt, body, seq) => {
    const ts = Date.now() + seq;
    const fromId = 'user_a_test';
    const sig = computeEnvelopeDigest(fromId, evt, seq, ts);
    processRealtimeBroadcast(GB, evt, { ...body, fromId, seq, ts, sig });
  };

  // 1) Pos + Appearance + Companions
  sendSigned('pos', {
    ...snapA,
    id: 'user_a_test',
    name: 'Kiếm Thần A',
    x: 1800,
    y: 1800,
    hp: 1500,
    mhp: 1500,
    companions: [{ id: 'disc_1', ownerId: 'user_a_test', kind: 'disciple', sprite: 'disciple_heaven', name: 'Lý Tiêu Dao', lv: 45, x: 1840, y: 1820, dir8: 2, animState: 'run' }],
  }, 1);

  const visPlayers = getVisibleRemotePlayers(GB);
  assert.equal(visPlayers.length, 1);
  assert.equal(visPlayers[0].outfitKey, 'outfit_male_tier5');
  assert.equal(visPlayers[0].visibilityPrefs.showAura, false);
  assert.equal(visPlayers[0].visibilityPrefs.showLevel, false);

  const visComps = getVisibleRemoteCompanions(GB);
  assert.equal(visComps.length, 1);
  assert.equal(visComps[0].name, 'Lý Tiêu Dao');
  assert.equal(visComps[0].ownerName, 'Kiếm Thần A');

  // 2) Appearance live update (A turns visibility back ON & changes armor to tier 6)
  sendSigned('player_appearance_update', {
    ...snapA,
    outfitKey: 'outfit_male_tier6',
    visibilityPrefs: { showRealm: true, showSpiritRings: true, showAura: true, showLevel: true },
  }, 2);
  assert.equal(GB.remotePlayers.get('user_a_test').outfitKey, 'outfit_male_tier6');
  assert.equal(GB.remotePlayers.get('user_a_test').visibilityPrefs.showAura, true);

  // 3) Skill VFX Broadcast from A -> B
  const fxBefore = GB.FX.length;
  sendSigned('skill_vfx_broadcast', {
    casterId: 'user_a_test',
    skillId: 'thatsatkiem_s4',
    kind: 'aoe',
    elemColor: '#80deea',
    originX: 1800,
    originY: 1800,
    targetX: 1920,
    targetY: 1840,
    radius: 150,
  }, 3);
  assert.ok(GB.FX.length > fxBefore, 'Remote skill VFX must spawn directly in Player B FX queue');
  assert.ok(GB.remotePlayers.get('user_a_test')._atkAnimTimer > 0, 'Remote player weapon swing timer must activate');

  // 4) Open-World Sect live sync from A -> B
  sendSigned('sect_state_sync', {
    eventType: 'INSERT',
    sect: {
      id: 'sect_a_live_001',
      sect_name: 'Thanh Vân Kiếm Tông',
      leader_user_id: 'user_a_test',
      leader_name: 'Kiếm Thần A',
      zone_id: '0',
      center_x: 3400,
      center_y: 2600,
      radius: 1400,
      level: 2,
    },
  }, 4);
  const syncedSect = getOpenWorldSectById('sect_a_live_001');
  assert.ok(syncedSect, 'Player B must immediately see Player A 4-tier Sect');
  assert.equal(syncedSect.sect_name, 'Thanh Vân Kiếm Tông');
  assert.ok(syncedSect.npc_disciples.length > 0, 'Synced Sect must include living NPC disciples');
  clearOpenWorldSectsCache();
});

console.log(`ALL ${passed}/${passed} v2.7.0 GRIP, ULTRA INSTINCT AURA & MULTIPLAYER SYNC UNIT TESTS PASSED!`);
