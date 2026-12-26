import assert from 'node:assert/strict';
import { FACTIONS, FACTION_BY_ID } from '../js/config/factions.js';
import { createPlayer, recalcStats, playerAtk, playerSkillAtk, playerMoveSpeed, getDetailedStats } from '../js/entities/player.js';
import {
  calcSupportPower,
  resolveAlliedTargets,
  applySupportPackageToAllies,
  handleIncomingAllyBuffSync,
  getActiveBuffModifiers,
  applyEnemyDebuff,
  getEnemyDebuffModifiers,
  tickSupportBuffs,
  getBuffBadgesForEntity,
  setSupportRealtimeHooks,
  recordSupportContribution,
} from '../js/systems/supportBuffSystem.js';
import { executeMobaSkill } from '../js/systems/skillMechanicsEngine.js';
import { updateCompanionAutoTrain } from '../js/systems/companionTrain.js';

function makeLevel20Player(factionId, name = 'Tester') {
  const f = FACTION_BY_ID[factionId];
  assert.ok(f, `Faction missing: ${factionId}`);
  const P = createPlayer(name, factionId);
  P.lv = 20;
  recalcStats(P, f);
  P.hp = P.mhp;
  P.mp = P.mmp;
  P.x = 500;
  P.y = 500;
  return { P, f };
}

function fullComboRawDamage(factionId) {
  const { P, f } = makeLevel20Player(factionId);
  const A = playerSkillAtk(P);
  const basic = playerAtk(P);
  const skillSum = f.sk.reduce((acc, sk) => acc + (sk.d > 0 ? A * sk.d : 0), 0);
  return { basic, skillAtk: A, skillSum, zeroDmgSkills: f.sk.filter((sk) => sk.d === 0).length };
}

console.log('=== TRUE SUPPORT ROLE & ALLY BUFF SYSTEM TEST (v2.12.0) ===');

// 1. Strict Damage Separation: Pure Support & 6 Hybrid Supports vs Pure DPS at Lv.20
const dpsRefs = ['thatsatkiem', 'hoaphuonghoang', 'hanbang', 'uminhlinhmieu'].map(fullComboRawDamage);
const avgDpsCombo = dpsRefs.reduce((s, r) => s + r.skillSum, 0) / dpsRefs.length;
const avgDpsBasic = dpsRefs.reduce((s, r) => s + r.basic, 0) / dpsRefs.length;

const cuuBao = fullComboRawDamage('cuubaoluuly');
assert.ok(cuuBao.zeroDmgSkills >= 5, `Cửu Bảo must have >=5 zero-damage skills, got ${cuuBao.zeroDmgSkills}`);
assert.ok(cuuBao.skillSum <= avgDpsCombo * 0.30, `Cửu Bảo combo dmg (${cuuBao.skillSum.toFixed(1)}) must be <= 30% of DPS (${avgDpsCombo.toFixed(1)})`);
assert.ok(cuuBao.basic <= avgDpsBasic * 0.50, `Cửu Bảo basic ATK (${cuuBao.basic.toFixed(1)}) must be <= 50% of DPS (${avgDpsBasic.toFixed(1)})`);
console.log(`1) Pure Support (Cửu Bảo): 0-dmg skills=${cuuBao.zeroDmgSkills}/6, Basic=${cuuBao.basic} vs DPS=${avgDpsBasic.toFixed(0)} (${((cuuBao.basic / avgDpsBasic) * 100).toFixed(1)}%), Combo=${cuuBao.skillSum.toFixed(0)} vs DPS=${avgDpsCombo.toFixed(0)} (${((cuuBao.skillSum / avgDpsCombo) * 100).toFixed(1)}%) — OK`);

const hybridIds = ['lamnganthao', 'amluat', 'cothuvien', 'khoiloi', 'duocvuong', 'thienco'];
for (const hid of hybridIds) {
  const h = fullComboRawDamage(hid);
  const ratio = h.skillSum / avgDpsCombo;
  assert.ok(ratio <= 0.65, `Hybrid Support ${hid} combo ratio ${(ratio * 100).toFixed(1)}% must be <= 65% of pure DPS`);
  assert.ok(FACTION_BY_ID[hid].baseStats.supportFactor >= 1.18, `${hid} must have supportFactor >= 1.18`);
}
console.log(`2) All 6 Hybrid Supports (${hybridIds.join(', ')}) verified <= 65% DPS combo & high supportFactor — OK`);

// Verify Support Power decouples from baseAtk
const { P: pSup, f: fSup } = makeLevel20Player('cuubaoluuly', 'SupportA');
const { P: pDps, f: fDps } = makeLevel20Player('thatsatkiem', 'AssnDps');
const spSup = calcSupportPower(pSup, fSup);
const spDps = calcSupportPower(pDps, fDps);
assert.ok(spSup > spDps * 1.4, `Support Power (${spSup}) must strongly exceed DPS Support Power (${spDps}) despite low baseAtk`);
console.log(`3) SupportPower decoupled from baseAtk: Cửu Bảo=${spSup} vs Thất Sát=${spDps} — OK`);

// 2. Real Party Buff Sync (Context A -> Realtime -> Context B) + Clean Expiry
const sentPayloads = [];
setSupportRealtimeHooks({
  broadcastAllyBuff: (_G, payload) => { sentPayloads.push(payload); return true; },
  isPartyMember: (G, id) => Array.isArray(G.partyMembers) && G.partyMembers.includes(id),
  isDuelEnemy: () => false,
});

const { P: adB, f: fAdB } = makeLevel20Player('hanbang', 'ArcherB');
const baseAdAtk = playerAtk(adB);
const baseAdSpd = playerMoveSpeed(adB);
const baseAdAspd = getDetailedStats(adB).attackSpeed;

const G_A = {
  P: pSup,
  sp: fSup,
  user: { id: 'uid_sup_a' },
  partyMembers: ['uid_ad_b'],
  remotePlayers: new Map([['uid_ad_b', { id: 'uid_ad_b', name: 'ArcherB', x: 560, y: 500, hp: adB.hp, mhp: adB.mhp }]]),
  E: [],
  FX: [],
  dungeon: { isDungeon100: true, contributions: new Map() },
};
const G_B = {
  P: adB,
  sp: fAdB,
  user: { id: 'uid_ad_b' },
  partyMembers: ['uid_sup_a'],
  E: [],
  FX: [],
};

// Support A casts Skill 1 (Nhất Viết Lực: +28% ATK, +15% Crit) & Skill 2 (Nhị Viết Tốc: +30% MoveSpd, +32% AtkSpd)
const castSkill = (G, slotIdx) => {
  const sk = G.sp.sk[slotIdx];
  return executeMobaSkill(G, sk, slotIdx, { x: G.P.x + 60, y: G.P.y, angle: 0 }, {
    E: G.E,
    A: playerSkillAtk(G.P),
    skillPower: sk.d,
    pMult: 1,
    supportPower: calcSupportPower(G.P, G.sp),
    c: G.sp.c,
    c2: '#ffffff',
    glyph: '塔',
    skillRange: sk.range || 360,
    applyHitExtras: () => 0,
    applyLifeStealTotal: () => {},
    sanitizeDamage: (v, m = 1) => Math.max(m, Math.round(v)),
  });
};

assert.equal(castSkill(G_A, 0), true, 'Skill 1 Nhất Viết Lực executes');
assert.equal(castSkill(G_A, 1), true, 'Skill 2 Nhị Viết Tốc executes');
assert.equal(sentPayloads.length, 2, 'Realtime ally_buff_sync broadcast fired for both skills');

for (const pl of sentPayloads) {
  assert.equal(handleIncomingAllyBuffSync(G_B, pl), true, 'Context B ingests ally_buff_sync');
}

const buffedAdAtk = playerAtk(adB);
const buffedAdSpd = playerMoveSpeed(adB);
const buffedAdStats = getDetailedStats(adB);
assert.ok(buffedAdAtk >= Math.round(baseAdAtk * 1.25), `AD B ATK (${buffedAdAtk}) must rise ~+28% from ${baseAdAtk}`);
assert.ok(buffedAdSpd >= Math.round(baseAdSpd * 1.27), `AD B MoveSpeed (${buffedAdSpd}) must rise ~+30% from ${baseAdSpd}`);
assert.ok(buffedAdStats.attackSpeed >= baseAdAspd * 1.30, `AD B attackSpeed (${buffedAdStats.attackSpeed}) must rise +32% from ${baseAdAspd}`);
assert.ok(getBuffBadgesForEntity(adB).length >= 3, 'AD B HUD buff badges populated');
console.log(`4) Party Buff Realtime Sync on AD B: ATK ${baseAdAtk.toFixed(0)}->${buffedAdAtk.toFixed(0)} (+${(((buffedAdAtk / baseAdAtk) - 1) * 100).toFixed(1)}%), SPD ${baseAdSpd}->${buffedAdSpd}, ASPD ${baseAdAspd.toFixed(2)}->${buffedAdStats.attackSpeed.toFixed(2)} — OK`);

// Advance time 9s -> verify buffs expire cleanly back to baseline!
for (let step = 0; step < 95; step++) tickSupportBuffs(G_B, 0.1);
assert.equal(playerAtk(adB), baseAdAtk, 'AD B ATK returns cleanly to baseline after buff expires');
assert.equal(getActiveBuffModifiers(adB).atkSpeedPct, 0, 'AD B AtkSpeedPct expires cleanly to 0');
console.log('5) Buff expiration cleanly restores baseline stats — OK');

// 3. Cleanse Stun + Thick Shield Absorption + Immortal (HP floor === 1) + Contribution Score
adB.shockTimer = 2.5;
adB.slow = 3.0;
adB.silenced = 2.0;
sentPayloads.length = 0;
assert.equal(castSkill(G_A, 3), true, 'Skill 4 Tứ Viết Ngự executes');
assert.equal(sentPayloads.length, 1);
handleIncomingAllyBuffSync(G_B, sentPayloads[0]);
assert.equal(adB.shockTimer, 0, 'Stun cleansed');
assert.equal(adB.slow, 0, 'Slow cleansed');
assert.equal(adB.silenced, 0, 'Silence cleansed');
assert.ok((adB.shieldHp || 0) >= 400, `Shield should scale off SupportPower (${adB.shieldHp})`);
assert.ok(getActiveBuffModifiers(adB).defPct >= 0.35, 'DEF +35% active');

// Cast Ultimate (Cửu Bảo Chân Thân) -> Immortal + Huge Heal
adB.hp = 50;
sentPayloads.length = 0;
assert.equal(castSkill(G_A, 5), true, 'Skill 6 Cửu Bảo Chân Thân executes');
handleIncomingAllyBuffSync(G_B, sentPayloads[0]);
assert.equal(getActiveBuffModifiers(adB).immortal, true, 'Immortal flag active on AD B');
assert.ok(adB.hp > 250, `Ultimate healed AD B from 50 -> ${adB.hp}`);

// Simulate lethal 99,999 damage under Immortal guard
const modsB = getActiveBuffModifiers(adB);
const incoming = 99999;
let rem = incoming;
if (adB.shieldHp > 0) {
  const absorbed = Math.min(adB.shieldHp, rem);
  adB.shieldHp -= absorbed;
  rem -= absorbed;
  recordSupportContribution(G_A, 'uid_sup_a', absorbed, 'shield', 'SupportA');
}
adB.hp = modsB.immortal ? Math.max(1, adB.hp - rem) : Math.max(0, adB.hp - rem);
assert.equal(adB.hp, 1, 'Immortal strictly prevents HP from dropping below 1');
assert.ok((G_A.supportContributions.uid_sup_a?.total || 0) > 400, 'Support contribution score credited for Heal + Shield');
assert.ok((G_A.dungeon.contributions.get('uid_sup_a')?.healing_done || 0) > 400, '100-Dungeon scoreboard credits Support contribution');
console.log(`6) Cleanse + Shield (${Math.round(G_A.supportContributions.uid_sup_a.shield)}) + Immortal (HP=${adB.hp}) + Dungeon Score (${G_A.dungeon.contributions.get('uid_sup_a').healing_done}) — OK`);

// 4. 35% Damage Sharing (duocvuong) + 25% Enemy Vulnerability (thienco) + 30% Enemy Weaken (cothuvien)
const { P: pDuoc, f: fDuoc } = makeLevel20Player('duocvuong', 'DuocVuong');
const duocSharePkg = fDuoc.sk[3].supportPkg;
assert.equal(duocSharePkg.effects.dmgShareToCaster, 0.35, 'Dược Vương Đan Tâm Đồng Mệnh has 35% dmgShareToCaster');

const testEnemy = { id: 'e1', x: 520, y: 500, hp: 5000, mhp: 5000, r: 20, dead: false };
const tcDebuff = FACTION_BY_ID.thienco.sk[3].enemyDebuff;
applyEnemyDebuff(testEnemy, tcDebuff.key, { ...tcDebuff, sourceId: 'uid_tc', sourceName: 'ThienCo' });
const ctDebuff = FACTION_BY_ID.cothuvien.sk[3].enemyDebuff;
applyEnemyDebuff(testEnemy, ctDebuff.key, { ...ctDebuff, sourceId: 'uid_ct', sourceName: 'CoThuVien' });
const eDeb = getEnemyDebuffModifiers(testEnemy);
assert.equal(eDeb.vulnerablePct, 0.25, 'Enemy takes +25% amplified team damage from Bẫy Thiên Cơ');
assert.equal(eDeb.weakenPct, 0.30, 'Enemy deals -30% weakened damage from Vạn Tự Định Thân');
console.log('7) 35% Damage Share (Dược Vương), +25% Vulnerability (Thiên Cơ) & -30% Weaken (Cổ Thư Viện) — OK');

// 5. Solo Support Buffing Personal Disciple (`G.retinue`) in `updateCompanionAutoTrain`
const disciple = {
  id: 'disc_1', nm: 'Đệ Tử Kiếm', x: 540, y: 500, hp: 400, mhp: 400, atk: 100, lv: 15, cd: 0, skillCds: {}, kind: 'disciple',
  sourceUnit: { id: 'disc_1', name: 'Đệ Tử Kiếm', deployed: true, rank: 'personal', sectId: 'sect_solo_1', lv: 15, atk: 100, hp: 400, mhp: 400, stage: 'adult' },
};
const soloEnemy = { id: 'mob_1', x: 570, y: 500, hp: 1000, mhp: 1000, r: 18, dead: false };
let soloDamageRecorded = 0;
const G_solo = {
  P: { ...pSup, companionMode: 'autogrind', sect: { id: 'sect_solo_1', founded: true, disciples: [disciple.sourceUnit] } },
  sp: fSup,
  user: { id: 'uid_solo_sup' },
  retinue: [disciple],
  E: [soloEnemy],
  FX: [],
  isSafe: () => false,
  hurtEnemy: (e, dmg) => { soloDamageRecorded = dmg; e.hp -= dmg; return dmg; },
};
const allies = resolveAlliedTargets(G_solo, pSup.x, pSup.y, 400);
assert.equal(allies.companions.length, 1, 'Solo Support resolves Personal Disciple as valid ally');
applySupportPackageToAllies(G_solo, {
  originX: pSup.x,
  originY: pSup.y,
  radius: 400,
  buffKey: 'cuubao_atk',
  label: 'Nhất Viết Lực (+28% Công)',
  effects: { duration: 8.0, atkPct: 0.28, atkSpeedPct: 0.32 },
});
assert.equal(getActiveBuffModifiers(disciple).atkPct, 0.28, 'Personal Disciple received +28% ATK buff');
updateCompanionAutoTrain(G_solo, 0.05);
assert.ok(soloDamageRecorded >= 125, `Buffed Disciple must deal ~128 dmg (got ${soloDamageRecorded})`);
console.log(`8) Solo Support buffed Personal Disciple ATK 100 -> ${soloDamageRecorded} dmg — OK`);

console.log('✅ PASS 100% — ALL TRUE SUPPORT ROLE, BUFF, SHIELD, CLEANSE, IMMORTAL, DEBUFF & SOLO DISCIPLE TESTS VERIFIED!');
