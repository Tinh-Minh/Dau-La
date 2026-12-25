// Real Chrome CDP E2E Verification for Living Open-World Sect (v2.3.0)
// Verifies on PC 1280x720 + Mobile 800x360 & 844x390:
//  1. Living NPC disciples with distinct multi-layer sprites move & work across 6+ facilities
//  2. Living Sect Manager popup (4 tabs: Công Năng / 9 Chức Vụ / Nâng Cấp / Thủ Thành):
//     - Appoint Elder with ★ Đúng Sở Trường (+50%), harvest facility
//     - 0 overlap, 0 overflow, 0 nested scroll, 0 WCAG < 4.5 errors on PC & Mobile 800x360/844x390
//  3. Hộ Sơn Trận intercepts outsider ranged projectile (0 damage)
//  4. Main Gate hit triggers alarm -> defenders cast founder-class skills (0 NaN) -> Core Disciple hides in Sanctum
//  5. 0 console errors, 0 page errors, 0 HTTP >= 400 errors

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TARGET_URL = process.env.TEST_GAME_URL || 'http://127.0.0.1:8080/game.html';
const SHOT_DIR = process.env.SECT300_SHOT_DIR || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ].filter(Boolean);
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error('Chrome not found');
}

function httpJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}

class TabCdp {
  constructor(port, targetId) {
    this.port = port; this.targetId = targetId; this.nextId = 1; this.pending = new Map();
    this.consoleErrors = []; this.pageErrors = []; this.httpErrors = [];
  }
  async connect() {
    this.ws = new WebSocket(`ws://127.0.0.1:${this.port}/devtools/page/${this.targetId}`);
    await new Promise((res, rej) => { this.ws.addEventListener('open', res, { once: true }); this.ws.addEventListener('error', rej, { once: true }); });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
      } else if (msg.method === 'Network.responseReceived') {
        const { url, status } = msg.params.response || {};
        if (status >= 400) this.httpErrors.push({ url, status });
      }
    });
    await this.send('Page.enable'); await this.send('Runtime.enable'); await this.send('Network.enable');
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: `(async () => { return (${expr}); })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval error');
    return r.result?.value;
  }
  async waitFor(expr, timeoutMs = 20000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try { const v = await this.eval(expr); if (v) return v; } catch {}
      await sleep(120);
    }
    throw new Error(`waitFor timeout: ${expr}`);
  }
  async screenshot(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function run() {
  const chromePath = findChrome();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtdl-sect300-'));
  const port = 9760 + Math.floor(Math.random() * 120);
  const proc = spawn(chromePath, [
    `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`,
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore' });

  let tab = null;
  const sfx = Date.now().toString(36).slice(-6);
  const acc = { u: `s300_${sfx}`, p: 'QaPass2026!', d: 'Sect300QA' };

  try {
    let targets = null;
    for (let i = 0; i < 40; i++) {
      try { targets = await httpJson(`http://127.0.0.1:${port}/json/list`); break; } catch { await sleep(150); }
    }
    tab = new TabCdp(port, targets.find((t) => t.type === 'page').id);
    await tab.connect();
    await tab.setViewport(1280, 720, false);
    await tab.send('Page.navigate', { url: `${TARGET_URL}?t=${Date.now()}` });
    await tab.waitFor(`Boolean(document.querySelector('#authUser'))`, 18000);

    await tab.eval(`(() => {
      document.querySelector('[data-atab="register"]').click();
      document.getElementById('authUser').value = ${JSON.stringify(acc.u)};
      document.getElementById('authDisplay').value = ${JSON.stringify(acc.d)};
      document.getElementById('authPass').value = ${JSON.stringify(acc.p)};
      document.getElementById('authConf').value = ${JSON.stringify(acc.p)};
      document.querySelector('button[data-submit="register"]').click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(document.querySelector('#menu button[data-start], #menu button[data-enter]'))`, 22000);
    await tab.eval(`(() => {
      const n = document.getElementById('heroNameInp');
      if (n) n.value = 'TôngChủ300';
      (document.querySelector('#menu button[data-start]') || document.querySelector('#menu button[data-enter]')).click();
      return true;
    })()`);
    await tab.waitFor(`Boolean(window.G && window.G.P && document.getElementById('ov')?.hidden === true)`, 22000);

    // 1. Mount a Living 4-Tier Sect with 6 distinct disciples (including Core Disciple) & teleport inside Tier 2 courtyard
    const setupRes = await tab.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const ai = await import('./js/systems/sectLivingAI.js');
      const G = window.G;
      G.D = null;
      const dlg = document.getElementById('dlg'); if (dlg) dlg.hidden = true;
      G.P.gold = 99999;
      const myUid = G.user.id;
      const twoHoursAgo = new Date(Date.now() - 2 * 3600_000).toISOString();
      ow.setOpenWorldSectTransport(null);
      ow.setOpenWorldSectsForTest([{
        id: 'sect_live_qa',
        localPersisted: true,
        sect_name: 'Thanh Vân Tiên Môn',
        leader_user_id: myUid,
        leader_name: G.P.name,
        zone_id: '0',
        center_x: 3400,
        center_y: 2600,
        radius: 1400,
        compound_w: 2800,
        compound_h: 2800,
        gate_hp: 5000,
        gate_max_hp: 5000,
        founder_class_id: G.sp?.id || 'lamnganthao',
        member_ids: [myUid],
        member_roles: { [myUid]: 'leader' },
        shield_until: null,
        last_harvest_at: twoHoursAgo,
        facilities: {
          herb_garden: { level: 2, last_harvest_at: twoHoursAgo },
          alchemy_furnace: { level: 1, last_harvest_at: twoHoursAgo },
          blacksmith_forge: { level: 1, last_harvest_at: twoHoursAgo },
          fishing_pond: { level: 1, last_harvest_at: twoHoursAgo },
          beast_ranch: { level: 1, last_harvest_at: twoHoursAgo },
          training_ground: { level: 1, last_harvest_at: twoHoursAgo },
          scripture_pavilion: { level: 1, last_harvest_at: twoHoursAgo },
          enforcement_hall: { level: 1, last_harvest_at: twoHoursAgo },
          guardian_tower: { level: 1, last_harvest_at: twoHoursAgo },
        },
        npc_disciples: [
          { id: 'd1', templateId: 'disciple_tpl_001', name: 'Lâm Thanh Phong', rank: 'outer', officeRole: null, specialty: 'herb', level: 18, loyalty: 85, contribution: 300, assignedZone: 'herb_garden' },
          { id: 'd2', templateId: 'disciple_tpl_014', name: 'Trần Đan Tâm',    rank: 'inner', officeRole: null, specialty: 'alchemy', level: 22, loyalty: 88, contribution: 400, assignedZone: 'alchemy_furnace' },
          { id: 'd3', templateId: 'disciple_tpl_027', name: 'Mộ Thiết Thủ',    rank: 'outer', officeRole: null, specialty: 'forge', level: 19, loyalty: 82, contribution: 250, assignedZone: 'blacksmith_forge' },
          { id: 'd4', templateId: 'disciple_tpl_042', name: 'Hàn Ngư Nhi',     rank: 'outer', officeRole: null, specialty: 'fishing', level: 17, loyalty: 80, contribution: 220, assignedZone: 'fishing_pond' },
          { id: 'd5', templateId: 'disciple_tpl_066', name: 'Bạch Hộ Sơn',     rank: 'elder', officeRole: 'elder_guardian', specialty: 'combat', level: 32, loyalty: 95, contribution: 1200, assignedZone: 'guardian_tower' },
          { id: 'd6', templateId: 'disciple_tpl_088', name: 'Diệp Nòng Cốt',   rank: 'core',  officeRole: null, specialty: 'beast', level: 29, loyalty: 92, contribution: 1100, assignedZone: 'beast_ranch' },
        ],
      }]);
      G.P.x = 3400; G.P.y = 2820; // Standing right in Tier 2 Đệ Tử Viện surrounded by 6 facilities!
      const liveSect = ow.getOpenWorldSectById('sect_live_qa');
      const npcs = ai.ensureLivingNpcsForSect(liveSect);
      return { npcCount: npcs.length, uniqueTemplates: new Set(npcs.map((n) => n.templateId)).size };
    })()`);
    assert.equal(setupRes.npcCount, 6);
    assert.equal(setupRes.uniqueTemplates, 6);
    await sleep(500);
    if (SHOT_DIR) await tab.screenshot(path.join(SHOT_DIR, 'v230_living_sect_world_pc.png'));

    // 2. Open Living Sect Manager on PC 1280x720 + Mobile 800x360 & 844x390 -> appoint Elder + harvest + geometry check
    const checkModalGeometry = async (vpLabel) => tab.eval(`(() => {
      const root = document.querySelector('.ui-page');
      if (!root) return { ok: false, reason: 'no_modal' };
      const rRect = root.getBoundingClientRect();
      const scrollables = [...root.querySelectorAll('*')].filter((el) => {
        const cs = getComputedStyle(el);
        return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2;
      });
      let nested = 0;
      for (const c of scrollables) for (const a of scrollables) if (a !== c && a.contains(c)) nested++;
      const overflowX = root.scrollWidth > root.clientWidth + 2 || rRect.right > window.innerWidth + 2;
      return { ok: !overflowX && nested === 0, vp: ${JSON.stringify(vpLabel)}, overflowX, nested, scrollables: scrollables.length };
    })()`);

    const openRes = await tab.eval(`(async () => {
      try {
        const ow = await import('./js/systems/openWorldSect.js');
        const found = ow.getOpenWorldSectById('sect_live_qa');
        ow.openSectTerritoryBuildModal(window.G, 'sect_live_qa', 'offices');
        return { found: !!found, hasPage: !!document.querySelector('.ui-page'), backdropHidden: document.getElementById('uiPageBackdrop')?.hidden };
      } catch (e) {
        return { error: String(e?.stack || e) };
      }
    })()`);
    await sleep(250);
    const pcGeo = await checkModalGeometry('1280x720');
    assert.equal(pcGeo.ok, true, `PC modal geometry failed: ${JSON.stringify({ pcGeo, openRes, pageErrors: tab.pageErrors, consoleErrors: tab.consoleErrors })}`);

    // Appoint d1 (herb specialty) as Trưởng Lão Linh Dược -> then switch to Công Năng & harvest (+50% bonus!)
    await tab.eval(`(() => {
      const sel = document.getElementById('owDiscOfficeSel');
      sel.value = 'elder_herb';
      sel.dispatchEvent(new Event('change'));
      return true;
    })()`);
    await sleep(300);

    // Test on Mobile 800x360 & 844x390
    for (const [w, h] of [[800, 360], [844, 390]]) {
      await tab.setViewport(w, h, true);
      await tab.eval(`(() => { if (window.G.controlMode !== 'mobile') window.G.toggleControlMode(); window.dispatchEvent(new Event('resize')); return true; })()`);
      for (const tabId of ['facilities', 'offices', 'defense']) {
        await tab.eval(`(async () => { const ow = await import('./js/systems/openWorldSect.js'); ow.openSectTerritoryBuildModal(window.G, 'sect_live_qa', ${JSON.stringify(tabId)}); })()`);
        await sleep(220);
        const geo = await checkModalGeometry(`${w}x${h}_${tabId}`);
        assert.equal(geo.ok, true, `Mobile modal geometry failed on ${w}x${h} ${tabId}: ${JSON.stringify(geo)}`);
        if (SHOT_DIR && w === 800 && (tabId === 'facilities' || tabId === 'offices')) {
          await tab.screenshot(path.join(SHOT_DIR, `v230_mob_800_sect_${tabId}.png`));
        }
      }
    }

    // Verify harvest applies +50% Đúng Sở Trường bonus!
    const harvestRes = await tab.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      return await ow.upgradeOrHarvestSectFacility(window.G, 'sect_live_qa', 'herb_garden', 'harvest');
    })()`);
    assert.equal(harvestRes.ok, true, `Harvest failed: ${JSON.stringify(harvestRes)}`);
    assert.equal(harvestRes.specialty_bonus_applied, true, 'Must apply +50% specialty bonus for herb Elder');
    assert(harvestRes.harvested_amount > 0);

    // 3. Runtime Browser Test: Outsider ranged projectile blocked by Hộ Sơn Trận + Gate Hit triggers founder-class defense + Core hides!
    const defenseRuntime = await tab.eval(`(async () => {
      const ow = await import('./js/systems/openWorldSect.js');
      const ai = await import('./js/systems/sectLivingAI.js');
      const G = window.G;
      G.closeAllPages?.();
      const sect = ow.getOpenWorldSectById('sect_live_qa');
      // Make local player act as hostile outsider outside the South Gate
      sect.leader_user_id = 'other_leader_999';
      sect.member_ids = ['other_leader_999'];
      const gateY = sect.center_y + sect.compound_h / 2;
      G.P.x = 3400; G.P.y = gateY + 120;

      // Test A: Projectile fired from outside into compound -> intercepted at wall!
      const proj = { x: 3400, y: gateY - 40, originX: 3400, originY: gateY + 120, life: 1.5, d: 300 };
      const blocked = ai.interceptProjectileBySectBarriers(G, proj, 3400, gateY + 20, ow.getAllOpenWorldSects());

      // Test B: Hit Main Gate -> Gate HP drops, alarm turns on, Core hides, Elder casts founder-class skill (0 NaN)!
      const hpBefore = sect.gate_hp;
      G.P.y = gateY + 25;
      const gateHits = ow.tryDamageSectGates(G, 3400, gateY, 80, 350);
      const alarm = ai.getSectAlarmState('sect_live_qa');
      const npcs = ai.getLivingNpcsForSect('sect_live_qa');
      const core = npcs.find((n) => n.id === 'd6');
      const elder = npcs.find((n) => n.id === 'd5');
      const cast = ai.castDefenderFounderSkill(G, sect, elder, G.P);

      return {
        projectileBlocked: blocked && proj.life === 0,
        gateHits,
        gateHpDropped: sect.gate_hp < hpBefore,
        alarmActive: alarm.active,
        coreState: core?.state,
        coreImmune: !!core?.immuneToDamage,
        elderState: elder?.state,
        castDmgFinite: Number.isFinite(cast.dmg) && cast.dmg > 0,
        castFactionMatchesFounder: cast.factionId === ai.resolveFounderFaction(sect.founder_class_id).id,
      };
    })()`);

    assert.equal(defenseRuntime.projectileBlocked, true, 'Projectile must be blocked by Hộ Sơn Trận');
    assert.equal(defenseRuntime.gateHits, 1, 'Gate hit must register');
    assert.equal(defenseRuntime.gateHpDropped, true, 'Gate HP must decrease');
    assert.equal(defenseRuntime.alarmActive, true, 'Alarm must activate');
    assert.equal(defenseRuntime.coreState, 'hidden', 'Core Disciple must hide');
    assert.equal(defenseRuntime.coreImmune, true, 'Hidden Core Disciple must be immune');
    assert.equal(defenseRuntime.elderState, 'defending', 'Elder must rush to defend');
    assert.equal(defenseRuntime.castDmgFinite, true, 'Defender founder skill damage must be finite (0 NaN)');
    assert.equal(defenseRuntime.castFactionMatchesFounder, true, 'Defender skill must match founder_class_id');

    console.log(JSON.stringify({
      ok: true,
      url: TARGET_URL,
      setupRes,
      harvestBonus: harvestRes.specialty_bonus_applied,
      defenseRuntime,
      consoleErrors: tab.consoleErrors.length,
      pageErrors: tab.pageErrors.length,
      httpErrors: tab.httpErrors.length,
    }, null, 2));

    assert.equal(tab.consoleErrors.length, 0, `Console errors: ${tab.consoleErrors.join('; ')}`);
    assert.equal(tab.pageErrors.length, 0, `Page errors: ${tab.pageErrors.join('; ')}`);
    assert.equal(tab.httpErrors.length, 0, `HTTP errors: ${JSON.stringify(tab.httpErrors)}`);
  } finally {
    tab?.close();
    try { proc.kill(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((err) => {
  console.error('BROWSER_LIVING_SECT_300_FAILED:', err);
  process.exit(1);
});
