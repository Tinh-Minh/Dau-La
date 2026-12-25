import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

import { makeMaterial } from '../js/config/items.js';
import { snapToSafeInteriorLand } from '../js/config/worldData.js';
import {
  SECT_DEFAULT_RADIUS,
  SECT_CREATION_GRACE_MS,
  clearOpenWorldSectsCache,
  setOpenWorldSectTransport,
  executeSectClaimLand,
  refreshOpenWorldSects,
  hydratePlayerSectFromSave,
  syncLocalPlayerSectOwnership,
  ingestRealtimeSectChange,
  getAllOpenWorldSects,
  getSectTierZones,
  getTierAtPoint,
  getMemberRole,
  canUserAccessSectTier,
  assignSectMemberRole,
  toggleSectAssembly,
  enforceOpenWorldSectBarrier,
} from '../js/systems/openWorldSect.js';

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✅ ${name}`);
}

function makeMockG(userId, name, x, y, gold = 8000, withFlag = true) {
  const bag = withFlag ? [makeMaterial('sect_claim_flag', 1)] : [];
  let milestoneSaves = 0;
  return {
    user: { id: userId, displayName: name },
    P: { name, x, y, hp: 600, mhp: 600, gold, bag, sect: null, khinhCongActive: false, mounted: false },
    FX: [],
    remotePlayers: new Map(),
    say: () => {},
    autoSave: () => {},
    saveNowMilestone: async () => { milestoneSaves++; return { ok: true }; },
    getMilestoneSaves: () => milestoneSaves,
  };
}

console.log('=== 4-Tier Sect Compound & Anti-Vanish Persistence Verification ===');

await test('1. Migration 008 SQL defines 4-tier columns, 100% RLS, Realtime, atomic save_revision & anti-vanish RPCs', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'database/migration_008_sect_4tier_fix.sql'), 'utf8');
  for (const token of [
    'CREATE TABLE IF NOT EXISTS public.open_world_sects',
    'compound_w',
    'compound_h',
    'member_roles',
    'assembly_open',
    'ENABLE ROW LEVEL SECURITY',
    'REVOKE ALL ON TABLE public.open_world_sects FROM PUBLIC, anon, authenticated',
    'GRANT SELECT ON TABLE public.open_world_sects TO anon, authenticated',
    'ALTER PUBLICATION supabase_realtime ADD TABLE public.open_world_sects',
    'app_private.sync_actor_sect_in_save',
    'public.rpc_sect_claim_land',
    'public.rpc_sect_get_my_status',
    'public.rpc_sect_assign_role',
    'public.rpc_sect_set_assembly',
    "'save_revision', v_new_rev",
    "item_id",
    "'open_world_sects'",
  ]) {
    assert.ok(sql.includes(token), `Migration 008 missing: ${token}`);
  }
  assert.doesNotMatch(sql, /service_role\s*[:=]\s*['"]eyJ/i);
});

await test('2. All 6 new 4-Tier architecture PNG sprites exist, valid PNG, registered in assetLoader.js', () => {
  const loaderSrc = fs.readFileSync(path.join(ROOT, 'js/core/assetLoader.js'), 'utf8');
  const keys = [
    'sect_grand_gate', 'sect_disciple_dorm', 'sect_elder_pavilion',
    'sect_master_palace', 'sect_library_pavilion', 'sect_stone_stairs',
  ];
  for (const k of keys) {
    assert.ok(loaderSrc.includes(`'${k}'`), `assetLoader.js missing '${k}'`);
    const p = path.join(ROOT, 'assets/sprites', `${k}.png`);
    assert.ok(fs.existsSync(p), `Missing PNG: ${p}`);
    const hdr = fs.readFileSync(p).subarray(0, 8);
    assert.deepEqual([...hdr], [137, 80, 78, 71, 13, 10, 26, 10], `${k}.png invalid PNG header`);
  }
});

await test('3. Anti-Vanish 2-Layer Lock: survives empty polls [], network errors, case-mismatched UUID & F5 reload', async () => {
  clearOpenWorldSectsCache();
  assert.ok(SECT_CREATION_GRACE_MS >= 20_000, 'Creation grace must be >= 20s');

  const spot = snapToSafeInteriorLand(0, 12800, 10200, 1400, 2000, 800);
  const gLeader = makeMockG('usr_TestLeader_01', 'Chưởng Môn Test', spot.x, spot.y, 6000, true);

  // Server-First transport: returns ok:true sect + save_revision, then simulates transient empty poll & network error!
  let pollMode = 'empty';
  let statusMode = 'present';
  let serverSectRow = null;

  setOpenWorldSectTransport({
    isSchemaReady: () => true,
    async claimLand({ sectName, zoneId, centerX, centerY, radius }) {
      serverSectRow = {
        id: '11111111-2222-3333-4444-555555555555',
        sect_name: sectName,
        leader_user_id: 'usr_testleader_01', // intentionally lowercase vs 'usr_TestLeader_01'!
        leader_name: 'Chưởng Môn Test',
        zone_id: zoneId,
        center_x: centerX,
        center_y: centerY,
        radius,
        compound_w: radius * 2,
        compound_h: radius * 2,
        level: 1,
        wall_level: 1,
        gate_hp: 5000,
        gate_max_hp: 5000,
        member_ids: ['usr_testleader_01'],
        member_roles: { usr_testleader_01: 'leader' },
        assembly_open: false,
        status: 'active',
        shield_until: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        siege_vulnerable: false,
      };
      return { ok: true, sect: serverSectRow, gold_left: 5000, save_revision: 42 };
    },
    async fetchAllSects() {
      if (pollMode === 'empty') return [];
      if (pollMode === 'null') return null;
      if (pollMode === 'error') throw new Error('Transient network hiccup');
      return serverSectRow ? [serverSectRow] : [];
    },
    async getMySectStatus() {
      if (statusMode === 'present') return { ok: true, has_sect: true, sect: serverSectRow, role: 'leader' };
      return { ok: true, has_sect: false, sect: null, role: null };
    },
  });

  const claimRes = await executeSectClaimLand(gLeader, 'Thái Thanh Tiên Tông', SECT_DEFAULT_RADIUS);
  assert.equal(claimRes.ok, true);
  assert.equal(gLeader.getMilestoneSaves(), 1, 'Must immediately flush Beat 2 milestone save after claiming!');
  assert.ok(gLeader.P.sect && gLeader.P.sect.territoryId === serverSectRow.id);
  assert.equal(gLeader.P.sect.role, 'leader');

  // Hammer with empty poll [], null poll, AND network error -> Sect MUST NOT vanish!
  pollMode = 'empty';
  await refreshOpenWorldSects(gLeader, true);
  assert.equal(getAllOpenWorldSects().length, 1, 'Empty poll [] MUST NOT wipe newly claimed sect');
  assert.ok(gLeader.P.sect && gLeader.P.sect.territoryId === serverSectRow.id);

  pollMode = 'null';
  await refreshOpenWorldSects(gLeader, true);
  assert.equal(getAllOpenWorldSects().length, 1);

  pollMode = 'error';
  await refreshOpenWorldSects(gLeader, true);
  assert.equal(getAllOpenWorldSects().length, 1);
  assert.ok(gLeader.P.sect && gLeader.P.sect.founded === true);

  // Simulate F5 Reload: wipe RAM cache, restore from saved P.sect.territorySnapshot!
  const savedSect = JSON.parse(JSON.stringify(gLeader.P.sect));
  clearOpenWorldSectsCache();
  gLeader.P.sect = savedSect;
  const hydrated = hydratePlayerSectFromSave(gLeader);
  assert.ok(hydrated && hydrated.id === serverSectRow.id, 'F5 reload must immediately hydrate sect from save snapshot');
  assert.equal(getAllOpenWorldSects().length, 1);

  // Explicit Server DELETE realtime event -> ONLY NOW should sect be wiped cleanly!
  ingestRealtimeSectChange(gLeader, { eventType: 'DELETE', old: { id: serverSectRow.id } });
  assert.equal(getAllOpenWorldSects().length, 0);
  assert.equal(gLeader.P.sect, null, 'Explicit server DELETE must cleanly reset P.sect to null');
});

await test('4. Server-First rejection: when Migration 008 is live and RPC fails, NEVER fakes a vanishing sect', async () => {
  clearOpenWorldSectsCache();
  const spot = snapToSafeInteriorLand(0, 12800, 10200, 1400, 2000, 800);
  const g = makeMockG('usr_fail_test', 'TestFail', spot.x, spot.y, 5000, true);
  setOpenWorldSectTransport({
    isSchemaReady: () => true,
    async claimLand() { return { ok: false, code: 'TERRITORY_OVERLAP', error: 'Server rejected overlap' }; },
  });
  const res = await executeSectClaimLand(g, 'FakeSect', SECT_DEFAULT_RADIUS);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'TERRITORY_OVERLAP');
  assert.equal(getAllOpenWorldSects().length, 0, 'Must NOT fake local sect when server rejects');
  assert.equal(g.P.sect, null);
  assert.equal(g.P.gold, 5000, 'Gold must NOT be deducted on server rejection');
});

await test('5. Grand 4-Tier Geometry (2800x2800) & Strict Role-Based Access + Siege Unlock', async () => {
  clearOpenWorldSectsCache();
  setOpenWorldSectTransport(null);
  const spot = snapToSafeInteriorLand(0, 12800, 10200, 1400, 2000, 800);
  const gLeader = makeMockG('usr_leader', 'Chưởng Môn', spot.x, spot.y, 8000, true);
  const res = await executeSectClaimLand(gLeader, 'Cửu Thiên Tiên Môn', SECT_DEFAULT_RADIUS);
  assert.equal(res.ok, true);
  const sect = res.sect;

  assert.ok(sect.compound_w >= 2200 && sect.compound_h >= 2800, `Compound ${sect.compound_w}x${sect.compound_h} too small`);
  assert.ok(sect.radius >= 1300, `Radius ${sect.radius} < 1300`);

  const z = getSectTierZones(sect);
  // Strict non-overlapping South -> North ascending order: T1 (bottom) > T2 > T3 > T4 (top)
  assert.ok(z.tier1.bottom > z.tier1.top);
  assert.equal(z.tier1.top, z.tier2.bottom);
  assert.ok(z.tier2.bottom > z.tier2.top);
  assert.equal(z.tier2.top, z.tier3.bottom);
  assert.ok(z.tier3.bottom > z.tier3.top);
  assert.equal(z.tier3.top, z.tier4.bottom);
  assert.ok(z.tier4.bottom > z.tier4.top);

  // Tier 2 (Đệ Tử Viện) must be the largest tier!
  const h1 = z.tier1.bottom - z.tier1.top;
  const h2 = z.tier2.bottom - z.tier2.top;
  const h3 = z.tier3.bottom - z.tier3.top;
  const h4 = z.tier4.bottom - z.tier4.top;
  assert.ok(h2 > h1 && h2 > h3 && h2 > h4, `Tier 2 (${h2}px) must be largest tier (T1=${h1}, T3=${h3}, T4=${h4})`);

  // Flag Altar sits inside Tier 4 (Đại Điện Chưởng Môn)!
  const flagTier = getTierAtPoint(sect, z.flagAltar.x, z.flagAltar.y);
  assert.equal(flagTier.tier, 4, 'Flag Altar must be in Tier 4 Đại Điện Chưởng Môn');

  // Leader appoints Elder & Disciple
  const rEld = await assignSectMemberRole(gLeader, sect.id, 'usr_elder', 'elder');
  assert.equal(rEld.ok, true);
  const rDis = await assignSectMemberRole(gLeader, sect.id, 'usr_disciple', 'inner_disciple');
  assert.equal(rDis.ok, true);
  assert.equal(getMemberRole(rDis.sect, 'usr_leader'), 'leader');
  assert.equal(getMemberRole(rDis.sect, 'usr_elder'), 'elder');
  assert.equal(getMemberRole(rDis.sect, 'usr_disciple'), 'inner_disciple');

  // Peace mode access checks (assembly_open = false)
  assert.equal(canUserAccessSectTier(rDis.sect, 'usr_disciple', 2).allowed, true);
  assert.equal(canUserAccessSectTier(rDis.sect, 'usr_disciple', 3).allowed, false, 'Disciple MUST be blocked from Tier 3 in peace');
  assert.equal(canUserAccessSectTier(rDis.sect, 'usr_disciple', 4).allowed, false, 'Disciple MUST be blocked from Tier 4 in peace');
  assert.equal(canUserAccessSectTier(rDis.sect, 'usr_elder', 3).allowed, true, 'Elder MUST enter Tier 3 freely');
  assert.equal(canUserAccessSectTier(rDis.sect, 'usr_elder', 4).allowed, false, 'Elder MUST be blocked from Tier 4 unless Assembly open');
  assert.equal(canUserAccessSectTier(rDis.sect, 'usr_leader', 4).allowed, true, 'Leader enters all 4 tiers freely');

  // Physical movement barrier test: Disciple walking up central stairs from Tier 2 -> Tier 3 is BLOCKED!
  const gDis = makeMockG('usr_disciple', 'Đệ Tử', z.bounds.cx, z.yWall23 - 10, 500, false);
  const blkDis = enforceOpenWorldSectBarrier(gDis, z.bounds.cx, z.yWall23 + 20);
  assert.equal(blkDis, true, 'Disciple crossing stairs into Tier 3 must be physically repelled');
  assert.ok(gDis.P.y > z.yWall23, 'Disciple pushed back to Tier 2');

  // Physical movement barrier test: Elder crossing Tier 2 -> Tier 3 ALLOWED, Tier 3 -> Tier 4 BLOCKED!
  const gEld = makeMockG('usr_elder', 'Trưởng Lão', z.bounds.cx, z.yWall23 - 10, 500, false);
  assert.equal(enforceOpenWorldSectBarrier(gEld, z.bounds.cx, z.yWall23 + 20), false, 'Elder walks smoothly into Tier 3');
  gEld.P.y = z.yWall34 - 10;
  assert.equal(enforceOpenWorldSectBarrier(gEld, z.bounds.cx, z.yWall34 + 20), true, 'Elder blocked at Tier 4 when assembly closed');

  // Leader opens Assembly -> Disciple CAN ascend to Tier 3; Tier 4 Master Gate remains locked for non-owners until inner_gate_hp <= 0!
  const asmRes = await toggleSectAssembly(gLeader, sect.id, true);
  assert.equal(asmRes.ok, true);
  assert.equal(canUserAccessSectTier(asmRes.sect, 'usr_disciple', 3).allowed, true);
  assert.equal(canUserAccessSectTier(asmRes.sect, 'usr_elder', 4).allowed, false, 'Tier 4 Master Gate stays locked for non-owner while inner_gate_hp > 0');
  assert.equal(canUserAccessSectTier(asmRes.sect, 'usr_leader', 4).allowed, true, 'Owner always accesses Tier 4 freely');

  // Close assembly & breach Main Gate + Tier 4 Inner Gate -> Tier 3 & Tier 4 unlock for attackers!
  await toggleSectAssembly(gLeader, sect.id, false);
  asmRes.sect.gate_hp = 0;
  assert.equal(canUserAccessSectTier(asmRes.sect, 'usr_enemy', 3).allowed, true);
  assert.equal(canUserAccessSectTier(asmRes.sect, 'usr_enemy', 4).allowed, false, 'Breaking outer gate alone must NOT unlock Tier 4 Master Gate');
  asmRes.sect.inner_gate_hp = 0;
  assert.equal(canUserAccessSectTier(asmRes.sect, 'usr_enemy', 4).allowed, true, 'Breaking Tier 4 Inner Gate unlocks Tier 4 Flag Circle');
});

console.log(`\n🎉 ALL ${passed} 4-TIER SECT & ANTI-VANISH PERSISTENCE TESTS PASSED!`);

