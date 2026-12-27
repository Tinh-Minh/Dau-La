// 23 Unique Cultivation Factions — Full MOBA (Liên Quân Mobile) 14-Mechanic Overhaul (v2.11.0)
// - Covers ALL 6 Core MOBA Classes (Đấu Sĩ, Sát Thủ, AD/Xạ Thủ, Đỡ Đòn, Pháp Sư, Support) + 17 Hybrids (A + B)
// - HARD ANTI-CIRCLE LAW: MAX 1 `ground_zone` per faction (20/23 have 0, 3/23 have 1); every faction uses >= 4 distinct MOBA mechanics!
// - Zero `px` jargon in UI labels; 184 unique skill icons (`skills/sk_<id>_1..6` & `p1..p2`) preserved 100%!

const SHAPE_LABEL_BY_MECH = {
  cone_slash: 'Hình quạt',
  line_pierce: 'Đường thẳng',
  beam_channel: 'Luồng thẳng',
  volley_fan: 'Quạt liên tiễn',
  moving_barrage: 'Vừa chạy vừa bắn',
  boomerang: 'Đường thẳng hai chiều',
  hook_pull: 'Móc kéo đường thẳng',
  wall_barrier: 'Tường chắn ngang',
  blink_backstab: 'Tốc biến / Lướt',
  untargetable_slash: 'Chém liên hoàn miễn chọn',
  stealth_empower: 'Bản thân · Ẩn thân',
  aa_steroid: 'Cường hóa đòn đánh',
  chain_bounce: 'Nảy chuỗi tầm xa',
  tether_link: 'Dây nối mục tiêu',
  shield_taunt_reflect: 'Quanh thân · Hộ thể',
  summon_or_trap: 'Đặt bẫy / Triệu hồi',
  multi_wave_or_execute: 'Dải sóng / Trảm quyết',
  ground_zone: 'Vùng trận địa',
};

const AIM_BY_MECH = {
  cone_slash: 'cone',
  line_pierce: 'line',
  beam_channel: 'line',
  volley_fan: 'cone',
  moving_barrage: 'line',
  boomerang: 'line',
  hook_pull: 'line',
  wall_barrier: 'wall',
  blink_backstab: 'blink',
  untargetable_slash: 'circle',
  stealth_empower: 'self_aoe',
  aa_steroid: 'self_aoe',
  chain_bounce: 'line',
  tether_link: 'line',
  shield_taunt_reflect: 'self_aoe',
  summon_or_trap: 'circle',
  multi_wave_or_execute: 'circle',
  ground_zone: 'circle',
};

const PHYSICAL_FACTION_IDS = new Set([
  'kimcuong', 'haothienchuy', 'thatsatkiem', 'uminhlinhmieu', 'hanbang',
  'huyetsat', 'thanhphong', 'nguthu', 'khoiloi', 'longtoc',
  'duocvuong', 'thienco', 'hondon',
]);

function makeSkill(factionId, slotIdx, cfg, defaultDamageType = 'physical') {
  const mechanic = cfg.mechanic || 'cone_slash';
  const isUltimate = !!(cfg.ultimate || slotIdx === 5);
  const shapeLabel = cfg.shapeLabel || SHAPE_LABEL_BY_MECH[mechanic] || 'Định hướng';
  return {
    id: `${factionId}_s${slotIdx + 1}`,
    factionId,
    slotIdx,
    slotRole: isUltimate ? 'ultimate' : mechanic,
    mechanic,
    kind: 'active',
    icon: cfg.icon || `skills/sk_${factionId}_${slotIdx + 1}`,
    n: cfg.n,
    c: cfg.c ?? 18,
    cd: cfg.cd ?? 6.0,
    t: cfg.t || 'aoe',
    r: cfg.r || cfg.aoeRadius || 160,
    d: cfg.d ?? 1.6,
    s: cfg.s || 0,
    range: cfg.range || 320,
    aimType: cfg.aimType || AIM_BY_MECH[mechanic] || 'line',
    width: cfg.width || 56,
    coneDeg: cfg.coneDeg || 100,
    aoeRadius: cfg.aoeRadius || cfg.r || 160,
    shapeLabel,
    rangeLabel: cfg.rangeLabel || shapeLabel,
    dmgSummary: cfg.dmgSummary || '',
    tagLabel: cfg.tagLabel || (isUltimate ? 'Tuyệt Kỹ' : shapeLabel),
    ultimate: isUltimate,
    lifesteal: cfg.lifesteal || 0,
    selfHealPct: cfg.selfHealPct || 0,
    healAlliesPct: cfg.healAlliesPct || 0,
    healOnReturn: cfg.healOnReturn || 0,
    shieldOnReturn: cfg.shieldOnReturn || 0,
    missingHpHealPerHit: cfg.missingHpHealPerHit || 0,
    healOnKillPct: cfg.healOnKillPct || 0,
    fullGuard: !!cfg.fullGuard,
    dotDmg: cfg.dotDmg || 0,
    dotDur: cfg.dotDur || 0,
    knockback: cfg.knockback || 0,
    pullDir: cfg.pullDir || null,
    pullOnReturn: !!cfg.pullOnReturn,
    dualPushIfClose: !!cfg.dualPushIfClose,
    pullBoth: !!cfg.pullBoth,
    chargeDist: cfg.chargeDist || 0,
    dashDist: cfg.dashDist || 0,
    dashBeforeWall: cfg.dashBeforeWall || 0,
    jumpBackDist: cfg.jumpBackDist || 0,
    blinkBehind: !!cfg.blinkBehind,
    nextDualShot: !!cfg.nextDualShot,
    fanCount: cfg.fanCount || 5,
    multiHit: cfg.multiHit || 1,
    barrageDur: cfg.barrageDur || 0,
    barrageShots: cfg.barrageShots || 0,
    beamDur: cfg.beamDur || 0,
    chainCount: cfg.chainCount || 0,
    spreadPoison: !!cfg.spreadPoison,
    shieldPct: cfg.shieldPct || 0,
    grantShieldPct: cfg.grantShieldPct || 0,
    shieldDur: cfg.shieldDur || 0,
    reflectPct: cfg.reflectPct || 0,
    reflectBullets: !!cfg.reflectBullets,
    tauntRadius: cfg.tauntRadius || 0,
    orbitCount: cfg.orbitCount || 0,
    cocoonInvuln: !!cfg.cocoonInvuln,
    novaDmg: !!cfg.novaDmg,
    wallWidth: cfg.wallWidth || 220,
    wallDur: cfg.wallDur || 4.0,
    cleanse: !!cfg.cleanse,
    partyBuffPct: cfg.partyBuffPct || 0,
    tetherEnemy: !!cfg.tetherEnemy,
    tetherDur: cfg.tetherDur || 0,
    stunAtEnd: !!cfg.stunAtEnd,
    undyingDur: cfg.undyingDur || 0,
    stealthDur: cfg.stealthDur || 0,
    empowerMult: cfg.empowerMult || 0,
    phaseInvuln: !!cfg.phaseInvuln,
    steroidDur: cfg.steroidDur || 0,
    atkSpdBonus: cfg.atkSpdBonus || 0,
    rangeBonus: cfg.rangeBonus || 0,
    bonusDmgMult: cfg.bonusDmgMult || 0,
    maxHpOnHitPct: cfg.maxHpOnHitPct || 0,
    maxHpDmgPct: cfg.maxHpDmgPct || 0,
    thirdHitEffect: cfg.thirdHitEffect || null,
    whirlwindDur: cfg.whirlwindDur || 0,
    stackTag: cfg.stackTag || null,
    stackApply: cfg.stackApply || 0,
    stackDetonate: !!cfg.stackDetonate,
    summonType: cfg.summonType || null,
    summonName: cfg.summonName || null,
    summonDur: cfg.summonDur || 0,
    summonPower: cfg.summonPower || 0,
    dualStarLaser: !!cfg.dualStarLaser,
    trapDur: cfg.trapDur || 0,
    trapRadius: cfg.trapRadius || 0,
    waveCount: cfg.waveCount || 0,
    waveSpan: cfg.waveSpan || 0,
    waveRadius: cfg.waveRadius || 0,
    executeMissingPct: cfg.executeMissingPct || 0,
    resetCdOnKillSlot: cfg.resetCdOnKillSlot ?? null,
    cdRefundOnHit: cfg.cdRefundOnHit || 0,
    mpRefundPerHit: cfg.mpRefundPerHit || 0,
    snipeScale: !!cfg.snipeScale,
    silenceDur: cfg.silenceDur || 0,
    charmDur: cfg.charmDur || 0,
    fearDur: cfg.fearDur || 0,
    armorBreakDur: cfg.armorBreakDur || 0,
    armorPenBonus: cfg.armorPenBonus || 0,
    critBonus: cfg.critBonus || 0,
    hpSacrificePct: cfg.hpSacrificePct || 0,
    damageType: cfg.damageType || (cfg.trueDamage ? 'true' : defaultDamageType),
    supportPkg: cfg.supportPkg || null,
    enemyDebuff: cfg.enemyDebuff || null,
    summonAuraBuff: cfg.summonAuraBuff || null,
    zoneAllyHealMult: cfg.zoneAllyHealMult || 0,
    zoneAllyCleanse: !!cfg.zoneAllyCleanse,
    isSupportSkill: !!(cfg.isSupportSkill || cfg.d === 0 || cfg.supportPkg),
    vfxRecipeId: cfg.vfxRecipeId || null,
    rootDur: cfg.rootDur || 0,
    stunDur: cfg.stunDur || 0,
    healReduceDur: cfg.healReduceDur || 0,
    dodgeBonusPct: cfg.dodgeBonusPct || 0,
    soloFallbackDmg: cfg.soloFallbackDmg || 0,
    decoyPounce: !!cfg.decoyPounce,
    stealthBriefSec: cfg.stealthBriefSec || 0,
    zigzagMark3: !!cfg.zigzagMark3,
    splitRefract2: !!cfg.splitRefract2,
    deflectBullets: !!cfg.deflectBullets,
    spawnZoneDur: cfg.spawnZoneDur || 0,
    chaseEnemy: !!cfg.chaseEnemy,
    trapCount: cfg.trapCount || 1,
    orbitVfxRecipeId: cfg.orbitVfxRecipeId || null,
    desc: cfg.desc || '',
    branches: cfg.branches || [
      { id: 'pwr', name: `${cfg.n} · Cường Hóa`, desc: 'Sát thương +30%', dMult: 1.3 },
      { id: 'ctl', name: `${cfg.n} · Khống Chế`, desc: 'Làm chậm thêm 2s', rMult: 1.2, slow: 2, dMult: 1.1 },
    ],
  };
}

function makePassive(factionId, idx, cfg) {
  return {
    id: `${factionId}_p${idx + 1}`,
    factionId,
    kind: 'passive',
    icon: cfg.icon || `skills/sk_${factionId}_p${idx + 1}`,
    n: cfg.n,
    desc: cfg.desc,
    bonuses: cfg.bonuses || {},
  };
}

function buildFaction(def) {
  const primaryPowerType = def.primaryPowerType || (PHYSICAL_FACTION_IDS.has(def.id) ? 'physical' : 'magic');
  const isPhys = primaryPowerType === 'physical';
  const bsRaw = def.baseStats || {};
  const grRaw = def.statGrowth || {};
  const rawAtk = Number(bsRaw.baseAtk) || 14;
  const rawSkillAtk = Number(bsRaw.baseSkillAtk) || 16;
  const rawDef = Number(bsRaw.baseDef) || 10;
  const rawGAtk = Number(grRaw.atk) || 3.0;
  const rawGSkill = Number(grRaw.skillAtk) || 3.4;
  const rawGDef = Number(grRaw.def) || 1.3;

  // Dual Power (Physical vs Magic) & Dual Defense (Physical Def vs Magic Def)
  const basePhysicalPower = bsRaw.basePhysicalPower ?? (isPhys ? Math.max(rawAtk, Math.round((rawAtk + rawSkillAtk) * 0.5)) : Math.max(5, Math.round(rawSkillAtk * 0.40)));
  const baseMagicPower = bsRaw.baseMagicPower ?? (isPhys ? Math.max(5, Math.round(basePhysicalPower * 0.40)) : Math.max(rawSkillAtk, Math.round((rawAtk + rawSkillAtk) * 0.5)));
  const physicalDef = bsRaw.physicalDef ?? Math.max(3, Math.round(rawDef * (isPhys ? 1.15 : 0.90)));
  const magicDef = bsRaw.magicDef ?? Math.max(3, Math.round(rawDef * (isPhys ? 0.90 : 1.15)));

  const gPhys = grRaw.physicalPower ?? (isPhys ? Math.max(rawGAtk, rawGSkill) : +(Math.max(rawGSkill, 1.5) * 0.40).toFixed(2));
  const gMagic = grRaw.magicPower ?? (isPhys ? +(Math.max(rawGAtk, 1.5) * 0.40).toFixed(2) : Math.max(rawGSkill, rawGAtk));
  const gPhysDef = grRaw.physicalDef ?? +(rawGDef * (isPhys ? 1.12 : 0.88)).toFixed(2);
  const gMagicDef = grRaw.magicDef ?? +(rawGDef * (isPhys ? 0.88 : 1.12)).toFixed(2);

  const baseStats = {
    ...bsRaw,
    basePhysicalPower,
    baseMagicPower,
    physicalDef,
    magicDef,
    magicPen: bsRaw.magicPen ?? (isPhys ? Math.round((bsRaw.armorPen || 0.08) * 50) / 100 : (bsRaw.armorPen || 0.14)),
  };
  const statGrowth = {
    ...grRaw,
    physicalPower: gPhys,
    magicPower: gMagic,
    physicalDef: gPhysDef,
    magicDef: gMagicDef,
  };

  const activeSkills = def.skills.map((s, idx) => makeSkill(def.id, idx, s, primaryPowerType));
  const passives = def.passives.map((p, idx) => makePassive(def.id, idx, p));
  return {
    id: def.id,
    n: def.n,
    element: def.element,
    roleTag: def.roleTag,
    mobaClass: def.mobaClass || def.roleTag,
    archetype: def.archetype,
    primaryPowerType,
    powerTypeLabel: isPhys ? 'Vật Lý' : 'Ma Pháp',
    isPureSupport: !!def.isPureSupport,
    isSupportRole: !!(def.isPureSupport || /Support/i.test(def.roleTag || '')),
    sprite: def.sprite || 'hero_thanh_van',
    emblem: `faction_${def.id}`,
    weaponSprite: def.weaponSprite,
    c: def.c,
    d: def.d,
    rng: def.rng ? 1 : 0,
    basicRange: def.basicRange || 220,
    basicAimType: def.basicAimType || 'line',
    basicWidth: def.basicWidth || 32,
    basicRangeLabel: def.basicRangeLabel || (def.rng ? 'Tầm xa' : 'Cận chiến'),
    baseStats,
    statGrowth,
    statRatings: def.statRatings,
    visualSignature: def.visualSignature,
    sk: activeSkills,
    passives,
  };
}

export const FACTIONS = [
  // ===== 0. LAM NGÂN THẢO — [Support + Pháp Sư] =====
  buildFaction({
    id: 'lamnganthao', n: 'Lam Ngân Thảo', element: 'Mộc', roleTag: 'Support + Pháp Sư', mobaClass: 'Support + Pháp Sư', archetype: 'support_mage',
    sprite: 'hero_lamnganthao', weaponSprite: 'wpn_lam_ngan',
    c: '#69f0ae', d: 'Trợ thủ hồi phục & bảo kê: sóng hạt hồi máu liên tục, giảm 20% công địch, tường gai tạo khiên & rừng trị liệu giải khống', rng: 0, basicRange: 215,
    baseStats: { baseHP: 188, baseMP: 148, baseAtk: 9, baseSkillAtk: 13, baseDef: 11, critRate: 5, critDmg: 148, moveSpeed: 156, attackSpeed: 0.98, armorPen: 0.04, lifeSteal: 0.05, dmgReduction: 0.09, attackRange: 215, supportFactor: 1.32 },
    statGrowth: { hp: 26, mp: 19, atk: 2.0, skillAtk: 2.5, def: 1.45 },
    statRatings: { dmg: 46, surv: 85, cc: 96, mob: 46 },
    visualSignature: { motion: 'whip_lash', coreColor: '#b9f6ca', rimColor: '#00c853', particleColor: '#69f0ae', particleShape: 'leaf', audioStyle: 'nature', glyph: '藤' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'lnt_s1_vine_cone_spike', n: 'Ngân Đằng Xuyên Địa', tagLabel: 'Khống Chế · Chông Dây Leo', dmgSummary: '90% Công · Làm chậm ngắn', shapeLabel: 'Chông nón zíc-zắc', c: 14, cd: 4.5, d: 0.90, s: 1.6, range: 260, aoeRadius: 210, coneDeg: 85, desc: 'Dây leo trồi zíc-zắc thành chông nón đâm chéo kèm phấn hoa lam, gây sát thương vừa và làm chậm ngắn.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'lnt_s2_helix_leaf_shield', n: 'Mộc Giáp Liên Kết', tagLabel: 'Khiên Mộc · Tăng Giáp/Kháng', dmgSummary: '0% ST · Khiên mộc +14% Giáp/Kháng đồng minh', shapeLabel: 'Rễ xoắn kép bảo hộ', c: 18, cd: 8.0, d: 0, range: 360, aoeRadius: 360, shieldPct: 0.14, shieldDur: 4.5, supportPkg: { buffKey: 'lamngan_wood_armor', label: 'Mộc Giáp Liên Kết (+14% Giáp)', radius: 360, shieldMult: 1.05, shieldDur: 4.5, effects: { duration: 4.5, defPct: 0.14 } }, desc: 'Hai sợi rễ xoắn kép đan thành vảy giáp gỗ bảo hộ bản thân hoặc đồng minh gần nhất, tăng Giáp/Kháng và vỡ lá khi hứng đòn.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'lnt_s3_lasso_root_bind', n: 'Tử Đằng Quấn Khóa', tagLabel: 'Khống Chế · Trói Chân', dmgSummary: '75% Công · Trói chân ngắn', shapeLabel: 'Thòng lọng siết xoắn', c: 18, cd: 7.0, d: 0.75, rootDur: 1.6, s: 1.8, range: 340, width: 60, desc: 'Phóng dây leo vòng thòng lọng siết xoắn kèm hoa nở ngược, gây sát thương nhẹ và trói chân mục tiêu.' },
      { mechanic: 'tether_link', vfxRecipeId: 'lnt_s4_sine_leaf_heal', n: 'Xuân Phong Mộc Vũ', tagLabel: 'Hồi Phục · Giải Chậm', dmgSummary: '0% ST · Hồi HP đồng minh thấp máu + Giải chậm', shapeLabel: 'Lá sáng sóng sin tầm xa', c: 22, cd: 7.5, d: 0, range: 400, tetherDur: 1.4, cleanse: true, supportPkg: { buffKey: 'lamngan_spring_heal', label: 'Xuân Phong Mộc Vũ (Giải chậm)', radius: 400, maxLowHpTargets: 1, cleanse: true, healMult: 1.25, effects: { duration: 4.0, healRecvPct: 0.12 } }, desc: 'Lá sáng bay theo sóng sin tìm đồng minh thấp máu nhất (hoặc bản thân khi solo), hồi sinh lực và giải làm chậm.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'lnt_s5_root_pulse_zone', n: 'Sinh Cơ Kết Giới', tagLabel: 'Vùng Hồi HP · Làm Chậm', dmgSummary: '55% Công · Vùng hồi HP/s cho đội + Làm chậm địch', shapeLabel: 'Lưới gân lá 5 nhánh', c: 26, cd: 11.0, d: 0.55, dotDur: 4.2, s: 2.2, range: 340, aoeRadius: 210, zoneAllyHealMult: 0.65, supportPkg: { buffKey: 'lamngan_vital_zone', label: 'Sinh Cơ Kết Giới (HoT)', radius: 340, hotMult: 0.50, effects: { duration: 4.2, defPct: 0.10 } }, desc: 'Năm nhánh rễ đan thành lưới gân lá phát nhịp tim hồi máu liên tục cho đồng minh và làm chậm kẻ địch bên trong.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'lnt_s6_ancient_tree_lash', n: 'Lam Ngân Bá Hoàng Tế', tagLabel: 'Tuyệt Kỹ · Cổ Thụ Lam Ngân', dmgSummary: '145% Công · Trói ngắn + Hồi HP toàn đội', shapeLabel: 'Cổ thụ + 8 nhánh dây đập chéo', c: 46, cd: 20.0, d: 1.45, rootDur: 1.5, s: 2.4, range: 360, aoeRadius: 235, supportPkg: { buffKey: 'lamngan_ancient_tree', label: 'Lam Ngân Bá Hoàng (+15% Giảm ST)', radius: 380, cleanse: true, healMult: 1.35, effects: { duration: 4.5, dmgReductionPct: 0.15 } }, desc: 'Triệu hồi hư ảnh Cổ Thụ Lam Ngân phát quang cùng 8 nhánh dây leo đập chéo mặt đất gây sát thương diện rộng, trói ngắn và hồi sinh lực.' },
    ],
    passives: [
      { n: 'Sinh Cơ Bất Tuyệt', desc: '+190 Sinh Lực tối đa & +14 Phòng Thủ', bonuses: { hp: 190, def: 14 } },
      { n: 'Mộc Linh Tụ Khí', desc: '+75 Nội Năng (tăng mạnh Lực Trị Liệu)', bonuses: { mp: 75 } },
    ],
  }),

  // ===== 1. HẠO THIÊN CHÙY — [Đấu Sĩ + Đỡ Đòn] =====
  buildFaction({
    id: 'haothienchuy', n: 'Hạo Thiên Chùy', element: 'Lực/Thổ', roleTag: 'Đấu Sĩ + Đỡ Đòn', mobaClass: 'Đấu Sĩ + Đỡ Đòn', archetype: 'fighter_tank',
    sprite: 'hero_haothienchuy', weaponSprite: 'wpn_hao_thien',
    c: '#cfd8dc', d: 'Cận chiến phá giáp đòn nặng, đập nứt địa chấn, xoay chùy & khiên hắc kim', rng: 0, basicRange: 130, basicAimType: 'cone',
    baseStats: { baseHP: 226, baseMP: 82, baseAtk: 24, baseSkillAtk: 18, baseDef: 15, critRate: 8, critDmg: 165, moveSpeed: 148, attackSpeed: 0.90, armorPen: 0.26, lifeSteal: 0.04, dmgReduction: 0.13, attackRange: 130 },
    statGrowth: { hp: 32, mp: 10, atk: 4.5, skillAtk: 3.5, def: 2.0 },
    statRatings: { dmg: 91, surv: 88, cc: 76, mob: 40 },
    visualSignature: { motion: 'hammer_slam', coreColor: '#ffe082', rimColor: '#546e7a', particleColor: '#ffab40', particleShape: 'rock_shard', audioStyle: 'heavy', glyph: '錘' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'htc_s1_crack_slam', n: 'Trọng Chùy Toái Địa', tagLabel: 'Trọng Kích · Nứt Đất', dmgSummary: '165% Công · Làm chậm ngắn', shapeLabel: 'Bổ dọc 120° + 3 vết nứt', c: 14, cd: 3.6, d: 1.65, s: 1.6, range: 170, aoeRadius: 165, coneDeg: 120, desc: 'Vung búa 120° nện dọc mặt đất tạo 3 vết nứt chân chim cùng đá văng parabol, gây sát thương cao và làm chậm ngắn.' },
      { mechanic: 'aa_steroid', vfxRecipeId: 'htc_s2_spin_flail_dust', n: 'Huyền Thiết Toàn Phong', tagLabel: 'Xoay 2 Vòng · Tăng Tốc', dmgSummary: '195% Công quanh thân · Tăng tốc chạy nhẹ', shapeLabel: 'Trục nghiêng cuốn bụi lửa', c: 18, cd: 7.5, d: 1.95, range: 160, aoeRadius: 160, steroidDur: 2.6, whirlwindDur: 2.2, lifesteal: 0.10, supportPkg: { buffKey: 'htc_spin_spd', label: 'Toàn Phong (+15% Tốc)', radius: 120, effects: { duration: 2.6, moveSpeedPct: 0.15 } }, desc: 'Nghiêng trục xoay đại chùy 2 vòng cuốn bụi thấp và tia lửa ma sát, gây sát thương liên tục quanh thân và tăng tốc chạy.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'htc_s3_dash_u_shockwave', n: 'Chấn Sơn Đột Kích', tagLabel: 'Lướt Húc · Phá Giáp', dmgSummary: '155% Công · Đẩy lùi · Giảm giáp địch', shapeLabel: 'Rãnh đất + Sóng chữ U', c: 18, cd: 7.0, d: 1.55, range: 230, dashDist: 220, knockback: 70, armorBreakDur: 4.0, armorPenBonus: 0.22, desc: 'Lướt kéo rãnh đất thúc ngang sóng chấn động chữ U, đẩy lùi và phá giảm giáp kẻ địch.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'htc_s4_anvil_barrier', n: 'Thiết Bích Hộ Thân', tagLabel: 'Khiên Hắc Kim · Phản ST', dmgSummary: 'Khiên 18% HP · Phản 25% ST nhẹ', shapeLabel: 'Khiên kim loại tóe tia hàn', c: 24, cd: 10.0, d: 1.10, range: 165, aoeRadius: 165, shieldPct: 0.18, shieldDur: 4.2, reflectPct: 0.25, fullGuard: true, novaDmg: true, desc: 'Cắm đại chùy dựng khối khiên kim loại hấp thụ 18% HP tối đa, tóe tia lửa hàn và phản nhẹ sát thương khi trúng đòn.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'htc_s5_triple_diag_hammers', n: 'Cửu Trọng Loạn Phi Vũ', tagLabel: '3 Nhịp Phá Giáp · Choáng', dmgSummary: '260% Công (3 nhịp) · Phá giáp · Choáng ngắn', shapeLabel: '3 bóng búa rơi lệch 45°', c: 28, cd: 9.5, d: 2.60, waveCount: 3, waveSpan: 170, waveRadius: 105, range: 270, armorBreakDur: 4.5, armorPenBonus: 0.35, stunDur: 0.9, desc: 'Ba bóng trọng chùy rơi lệch pha góc 45° kèm sóng bụi tầng, gây 3 nhịp sát thương phá giáp và choáng ngắn ở nhịp cuối.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'htc_s6_molten_giant_hammer', n: 'Hạo Thiên Chân Thân Kích', tagLabel: 'Tuyệt Kỹ · Trọng Chùy Dung Nham', dmgSummary: '360% Công · Phá giáp sâu · Hất văng', shapeLabel: 'Trọng chùy khổng lồ nhảy bổ', c: 48, cd: 20.0, d: 3.60, s: 2.5, range: 260, aoeRadius: 210, knockback: 95, armorBreakDur: 5.5, armorPenBonus: 0.45, executeMissingPct: 0.10, desc: 'Hạo Thiên Trọng Chùy phồng lớn nhảy cầu vồng bổ xuống hố dung nham gây sát thương AoE cao, phá giáp sâu và hất văng.' },
    ],
    passives: [
      { n: 'Cự Lực Phá Giáp', desc: '+22 Công Vật Lý & +12 Phòng Thủ', bonuses: { atk: 22, def: 12 } },
      { n: 'Hạo Thiên Cốt Cách', desc: '+210 Sinh Lực tối đa', bonuses: { hp: 210 } },
    ],
  }),

  // ===== 2. HỎA PHƯỢNG HOÀNG — [Pháp Sư Thuần] =====
  buildFaction({
    id: 'hoaphuonghoang', n: 'Hỏa Phượng Hoàng', element: 'Hỏa', roleTag: 'Pháp Sư Thuần', mobaClass: 'Pháp Sư Thuần', archetype: 'pure_mage',
    sprite: 'hero_hoaphuonghoang', weaponSprite: 'wpn_phuong_hoang',
    c: '#ff7043', d: 'Dồn sát thương phép rực lửa: cầu lửa nảy, tia laser quét, tường lửa & đại Phượng Hoàng', rng: 1, basicRange: 365,
    baseStats: { baseHP: 136, baseMP: 134, baseAtk: 12, baseSkillAtk: 27, baseDef: 6, critRate: 13, critDmg: 180, moveSpeed: 164, attackSpeed: 1.04, armorPen: 0.18, lifeSteal: 0.02, dmgReduction: 0.02, attackRange: 365 },
    statGrowth: { hp: 18, mp: 18, atk: 2.6, skillAtk: 4.9, def: 0.85 },
    statRatings: { dmg: 96, surv: 50, cc: 58, mob: 72 },
    visualSignature: { motion: 'wing_cast', coreColor: '#fff176', rimColor: '#ff3d00', particleColor: '#ff7043', particleShape: 'feather', audioStyle: 'fire', glyph: '鳳' },
    skills: [
      { mechanic: 'volley_fan', vfxRecipeId: 'hph_s1_feather_converge', n: 'Phượng Vũ Liên Tiễn', tagLabel: '3 Lông Lửa · Tích Bỏng', dmgSummary: '150% Công · Chụm cung + Tích Bỏng', shapeLabel: '3 lông lửa chụm cung', c: 14, cd: 3.6, d: 1.50, fanCount: 3, coneDeg: 38, range: 380, stackTag: 'burn', stackApply: 1, desc: 'Phóng 3 lông lửa xòe quạt chụm cung cùng tro xoắn, gây sát thương và tích cộng dồn Bỏng nhẹ.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'hph_s2_wing_dash_ember', n: 'Hỏa Dực Đạp Không', tagLabel: 'Cơ Động · Cánh Phượng Lướt', dmgSummary: '145% Công · Lướt đốt kẻ lướt qua', shapeLabel: 'Đôi cánh phượng đẩy lướt', c: 18, cd: 7.0, d: 1.45, range: 250, dashDist: 240, stackTag: 'burn', stackApply: 1, desc: 'Tung đôi cánh phượng lửa đẩy lướt về trước kéo theo dải lông uốn sóng, đốt cháy mọi kẻ địch trên đường bay.' },
      { mechanic: 'wall_barrier', vfxRecipeId: 'hph_s3_living_7_flame_wall', n: 'Phượng Dực Hỏa Tường', tagLabel: '7 Cột Lửa Sống · Đẩy Nhẹ', dmgSummary: '145% Công · 7 cột lửa sống đốt DoT 4s + Đẩy nhẹ', shapeLabel: 'Bán nguyệt 7 cột lửa sống', c: 22, cd: 9.0, d: 1.45, range: 260, wallWidth: 210, wallDur: 4.0, knockback: 55, stackTag: 'burn', stackApply: 1, desc: 'Dựng bán nguyệt 7 cột ngọn lửa sống nhấp nhô có đầu lông phượng, đốt cháy theo giây và đẩy nhẹ kẻ chạm tường.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'hph_s4_ember_rain_scorch', n: 'Tàn Hỏa Lạc Vũ', tagLabel: 'Mưa Lửa · Vũng Than Nứt', dmgSummary: '265% Công · Giọt lửa theo nhịp + Đốt cháy', shapeLabel: 'Xoáy lửa rỏ giọt lệ', c: 26, cd: 8.5, d: 2.65, waveCount: 4, waveSpan: 180, waveRadius: 110, range: 400, stackTag: 'burn', stackApply: 1, desc: 'Gọi xoáy lửa trên đầu rỏ giọt lửa hình lệ loang thành vũng than nứt gây sát thương vùng theo nhịp và đốt cháy.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'hph_s5_phoenix_v_flyby', n: 'Hỏa Phượng Xuyên Vân', tagLabel: '3 Đợt Phượng Bay Chữ V', dmgSummary: '285% Công · Xuyên tuyến thẳng + Đốt cháy', shapeLabel: 'Đội hình 3 Phượng chữ V', c: 30, cd: 10.5, d: 2.85, s: 1.6, range: 520, width: 135, knockback: 60, stackTag: 'burn', stackApply: 2, desc: 'Thả 3 đợt Hỏa Phượng Hoàng vỗ cánh theo đội hình chữ V kéo đuôi tia lửa bay xuyên chiến trường và đốt cháy.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'hph_s6_rebirth_egg_nova', n: 'Dục Hỏa Niết Bàn', tagLabel: 'Tuyệt Kỹ · Trứng Lửa Tái Sinh', dmgSummary: '355% Công AoE · Sóng nhiệt kép + Hồi 16% HP', shapeLabel: 'Trứng dung nham → Đại Phượng', c: 48, cd: 20.0, d: 3.55, range: 210, aoeRadius: 215, selfHealPct: 0.16, shieldPct: 0.14, shieldDur: 2.5, novaDmg: true, knockback: 85, stackTag: 'burn', stackDetonate: true, desc: 'Cuộn trứng lửa nứt dung nham rồi bung đại Hỏa Phượng Hoàng quét sóng nhiệt kép cùng mưa lông vàng, gây ST AoE lớn và hồi nhẹ HP.' },
    ],
    passives: [
      { n: 'Phượng Hỏa Huyết Mạch', desc: '+24 Nội Công & +8% Bạo Kích', bonuses: { skillAtk: 24, crit: 8 } },
      { n: 'Niết Bàn Linh Dực', desc: '+18 Tốc Độ & +50 Nội Năng', bonuses: { spd: 18, mp: 50 } },
    ],
  }),

  // ===== 3. THẤT SÁT KIẾM — [Sát Thủ + Đấu Sĩ] =====
  buildFaction({
    id: 'thatsatkiem', n: 'Thất Sát Kiếm', element: 'Kim', roleTag: 'Sát Thủ + Đấu Sĩ', mobaClass: 'Sát Thủ + Đấu Sĩ', archetype: 'assassin_fighter',
    sprite: 'hero_thanh_van', weaponSprite: 'visual_wpn_1',
    c: '#80deea', d: 'Kiếm Tu bộc phát bạo kích, lướt kiếm sắc bén, tư thế phản trảm & chém ngôi sao miễn chọn', rng: 1, basicRange: 260,
    baseStats: { baseHP: 152, baseMP: 102, baseAtk: 24, baseSkillAtk: 25, baseDef: 8, critRate: 16, critDmg: 192, moveSpeed: 176, attackSpeed: 1.16, armorPen: 0.28, lifeSteal: 0.04, dmgReduction: 0.04, attackRange: 260 },
    statGrowth: { hp: 21, mp: 12, atk: 4.6, skillAtk: 4.7, def: 1.05 },
    statRatings: { dmg: 98, surv: 54, cc: 52, mob: 86 },
    visualSignature: { motion: 'sword_slash', coreColor: '#ffffff', rimColor: '#00b0ff', particleColor: '#80deea', particleShape: 'sword_petal', audioStyle: 'blade', glyph: '劍' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'tsk_s1_double_x_crescent', n: 'Thanh Phong Trảm Nguyệt', tagLabel: 'X-Trảm · Giảm Hồi Máu', dmgSummary: '155% Công · Giảm hồi máu địch 3s', shapeLabel: 'Lưỡi liềm đôi cắt chữ X', c: 12, cd: 3.2, d: 1.55, range: 185, aoeRadius: 175, coneDeg: 105, healReduceDur: 3.0, desc: 'Chém lưỡi liềm đôi cắt chữ X tóe chớp thép gây sát thương nhanh và giảm nhẹ khả năng hồi máu của địch.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'tsk_s2_needle_sword_beam', n: 'Kiếm Khí Xuyên Vân', tagLabel: 'Xuyên Thẳng Tầm Xa', dmgSummary: '175% Công · Bắn xuyên tầm xa + Giảm 0.8s CD', shapeLabel: 'Kiếm quang thon nhọn rẽ gió', c: 14, cd: 3.6, d: 1.75, range: 400, width: 52, cdRefundOnHit: 0.8, desc: 'Phóng dải kiếm quang thon nhọn rẽ gió xoắn đồng trục bắn xuyên thẳng tầm xa.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'tsk_s3_zigzag_triple_mark', n: 'Vạn Ảnh Thất Sát', tagLabel: 'Lướt Chữ Z · Kích Nổ 3 Dấu', dmgSummary: '195% Công · Lướt chữ Z tích 3 chỉ bạc nổ bào mòn', shapeLabel: 'Lướt chữ Z qua 3 điểm', c: 20, cd: 7.5, d: 1.95, range: 260, dashDist: 250, zigzagMark3: true, stackTag: 'sword_mark', stackApply: 3, critBonus: 12, desc: 'Lướt chữ Z qua 3 điểm để lại 3 chỉ bạc rồi đồng loạt lóe nổ bào mòn mục tiêu.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'tsk_s4_orbit_ellipse_blades', n: 'Hộ Thể Kiếm Hoàn', tagLabel: '4 Tiểu Kiếm Bạc · Phản Chém', dmgSummary: 'Giảm ST 1 nhịp · 4 tiểu kiếm bay elip phản chém', shapeLabel: '4 tiểu kiếm quỹ đạo elip', c: 22, cd: 9.0, d: 1.65, range: 155, aoeRadius: 155, shieldPct: 0.14, shieldDur: 4.5, orbitCount: 4, orbitVfxRecipeId: 'tsk_s4_orbit_ellipse_blades', desc: 'Triệu 4 thanh Tiểu Kiếm Bạc bay quỹ đạo elip nghiêng quanh eo giảm sát thương và tự phóng chém phản kẻ áp sát.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'tsk_s5_hexagram_sword_tether', n: 'Trường Kiếm Định Trận', tagLabel: 'Sao 6 Cánh · Bào Mòn + Chậm', dmgSummary: '245% Công · 6 tiểu kiếm nối tơ cắt + Làm chậm', shapeLabel: '6 tiểu kiếm cắm sao 6 cánh', c: 26, cd: 10.0, d: 2.45, dotDur: 3.8, s: 2.0, range: 340, aoeRadius: 180, armorBreakDur: 3.0, desc: 'Cắm 6 thanh Tiểu Kiếm Bạc thành trận sao 6 cánh nối tơ sáng nháy nhịp cắt bào mòn HP và làm chậm kẻ địch.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'tsk_s6_rift_vertical_cleave', n: 'Nhất Kiếm Khai Thiên', tagLabel: 'Tuyệt Kỹ · Rạch Khe Nứt', dmgSummary: '380% Công · Xuyên 35% Giáp/Kháng', shapeLabel: 'Tụ bụi sáng 0.35s → Rạch khe', c: 48, cd: 19.0, d: 3.80, range: 430, width: 92, armorPenBonus: 0.35, critBonus: 15, desc: 'Hút bụi sáng về lưỡi kiếm 0.35s rồi chém bổ rạch khe nứt trắng-lam dọc sân, gây sát thương dồn cao xuyên Giáp/Kháng.' },
    ],
    passives: [
      { n: 'Thất Sát Kiếm Tâm', desc: '+20 Công Vật Lý & +10% Bạo Kích', bonuses: { atk: 20, crit: 10 } },
      { n: 'Ngự Kiếm Thanh Phong', desc: '+18 Tốc Độ & +18 Nội Công', bonuses: { spd: 18, skillAtk: 18 } },
    ],
  }),

  // ===== 4. U MINH LINH MIÊU — [Sát Thủ Thuần] =====
  buildFaction({
    id: 'uminhlinhmieu', n: 'U Minh Linh Miêu', element: 'Ám', roleTag: 'Sát Thủ Thuần', mobaClass: 'Sát Thủ Thuần', archetype: 'pure_assassin',
    sprite: 'hero_u_lan', weaponSprite: 'visual_wpn_2',
    c: '#ba68c8', d: 'Thích khách bóng tối: tàng hình chí mạng, tốc biến sau lưng, phi tiêu boomerang & bách trảm miễn chọn', rng: 0, basicRange: 125, basicAimType: 'cone',
    baseStats: { baseHP: 122, baseMP: 92, baseAtk: 26, baseSkillAtk: 20, baseDef: 5, critRate: 19, critDmg: 198, moveSpeed: 194, attackSpeed: 1.30, armorPen: 0.26, lifeSteal: 0.08, dmgReduction: 0.01, attackRange: 125 },
    statGrowth: { hp: 16, mp: 11, atk: 4.8, skillAtk: 3.9, def: 0.72 },
    statRatings: { dmg: 95, surv: 38, cc: 56, mob: 98 },
    visualSignature: { motion: 'claw_flurry', coreColor: '#ea80fc', rimColor: '#4a148c', particleColor: '#ba68c8', particleShape: 'claw', audioStyle: 'shadow', glyph: '影' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'umlm_s1_triple_claw_slash', n: 'U Ảnh Trảo Kích', tagLabel: '3 Vuốt Tím Đen · Tăng Crit', dmgSummary: '165% Công · Tăng tỷ lệ Crit đòn kế', shapeLabel: '3 vết cào vuốt đầu móng ngọc', c: 12, cd: 3.4, d: 1.65, range: 145, aoeRadius: 145, coneDeg: 95, critBonus: 15, stackTag: 'shadow', stackApply: 1, desc: 'Rạch 3 vết cào vuốt tím đen sáng ngọc ở đầu móng, gây sát thương cận chiến và tăng tỷ lệ Chí Mạng đòn kế.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'umlm_s2_scatter_backstab', n: 'Mộng Điệp Ẩn Thân', tagLabel: 'Tốc Biến Sau Lưng · Đột Kích', dmgSummary: '175% Công · Hiện sau lưng + Tăng ST lộ diện', shapeLabel: 'Tan đàn bóng → Chớp đồng tử', c: 18, cd: 6.5, d: 1.75, s: 1.5, range: 285, dashDist: 280, blinkBehind: true, critBonus: 20, desc: 'Tan thành đàn bóng nhỏ chạy dạt rồi hiện ngay sau lưng mục tiêu kèm chớp đồng tử, tăng sát thương đòn lộ diện.' },
      { mechanic: 'summon_or_trap', vfxRecipeId: 'umlm_s3_decoy_cat_pounce', n: 'Linh Miêu Hoán Ảnh', tagLabel: 'Lộn Ngược · Bóng Mèo Vồ Nổ', dmgSummary: '155% Công · Thoát thân · Nổ khói mực sau 0.6s làm chậm', shapeLabel: 'Bóng mèo vẫy đuôi → Vồ nổ', c: 18, cd: 7.5, d: 1.55, s: 2.2, range: 210, jumpBackDist: 175, trapRadius: 95, aoeRadius: 135, trapDur: 0.65, decoyPounce: true, desc: 'Lộn ngược thoát thân để lại bóng U Minh Linh Miêu vẫy đuôi, 0.6s sau vồ nổ khói mực làm chậm kẻ truy đuổi.' },
      { mechanic: 'stealth_empower', vfxRecipeId: 'umlm_s4_pawprint_stride', n: 'Mị Ảnh Dạ Hành', tagLabel: 'Tốc Chạy · Né Tránh Ngắn', dmgSummary: 'Tăng tốc chạy + Né tránh ngắn hạn + Cường hóa đòn đánh', shapeLabel: 'Khói đuôi mèo + Dấu chân ngọc', c: 22, cd: 8.5, d: 1.40, range: 130, stealthDur: 2.4, empowerMult: 1.65, dodgeBonusPct: 18, desc: 'Khói đuôi mèo uốn chân để lại dấu chân phát quang ngọc bích, tăng tốc chạy và né tránh trong thời gian ngắn.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'umlm_s5_scissor_shadow_claws', n: 'Tử Thần Dạ Trảo', tagLabel: 'Cặp Vuốt Mũi Kéo · Kết Liễu', dmgSummary: '215% Công + 15% HP đã mất · Khống chế cực ngắn', shapeLabel: 'Mắt mèo lóe → 2 vuốt mũi kéo', c: 26, cd: 9.5, d: 2.15, range: 230, aoeRadius: 135, stunDur: 0.7, executeMissingPct: 0.15, stackTag: 'shadow', stackDetonate: true, desc: 'Cặp mắt mèo xanh lóe sáng rồi 2 vuốt bóng tối khép kiểu mũi kéo gây khống chế cực ngắn và sát thương cộng thêm lên mục tiêu thấp máu.' },
      { mechanic: 'untargetable_slash', vfxRecipeId: 'umlm_s6_pentagram_5_dash', n: 'U Minh Cửu Mệnh Loạn Vũ', tagLabel: 'Tuyệt Kỹ · Sao 5 Cánh + Ẩn 0.5s', dmgSummary: '395% Công (5 nhịp) · Tàng hình chớp nhoáng 0.5s', shapeLabel: 'Sương tím + 5 bóng sao 5 cánh', c: 46, cd: 18.5, d: 3.95, range: 225, aoeRadius: 225, lifesteal: 0.16, stealthBriefSec: 0.5, desc: 'Phủ sương tím cục bộ, 5 bóng lướt hình sao 5 cánh rồi chụm đá hạ thế gây 5 nhịp sát thương liên hoàn và tàng hình chớp nhoáng 0.5s.' },
    ],
    passives: [
      { n: 'Ám Ảnh Thân Pháp', desc: '+30 Tốc Độ & +12% Bạo Kích', bonuses: { spd: 30, crit: 12 } },
      { n: 'Thệ Hồn Miêu Trảo', desc: '+18 Công Vật Lý', bonuses: { atk: 18 } },
    ],
  }),

  // ===== 5. CỬU BẢO LƯU LY THÁP — [Support / Trợ Thủ Thuần] =====
  buildFaction({
    id: 'cuubaoluuly', n: 'Cửu Bảo Lưu Ly Tháp', element: 'Quang', roleTag: 'Support / Trợ Thủ Thuần', mobaClass: 'Support / Trợ Thủ Thuần', archetype: 'pure_support', isPureSupport: true,
    sprite: 'hero_linh_dao', weaponSprite: 'visual_wpn_3',
    c: '#ffd54f', d: 'Thần Tháp Tăng Ích Số 1 Đại Lục: 5/6 chiêu thuần Buff Công, Tốc, Hồi Nội Lực, Giảm Hồi Chiêu, Giải Khống, Khiên dày & Bất Tử cứu đội', rng: 1, basicRange: 345,
    baseStats: { baseHP: 196, baseMP: 175, baseAtk: 6, baseSkillAtk: 8, baseDef: 13, critRate: 5, critDmg: 140, moveSpeed: 158, attackSpeed: 0.94, armorPen: 0.02, lifeSteal: 0.02, dmgReduction: 0.13, attackRange: 345, supportFactor: 1.50 },
    statGrowth: { hp: 28, mp: 24, atk: 1.4, skillAtk: 1.8, def: 1.7 },
    statRatings: { dmg: 28, surv: 93, cc: 78, mob: 48 },
    visualSignature: { motion: 'pagoda_halo', coreColor: '#ffffff', rimColor: '#ffd740', particleColor: '#80deea', particleShape: 'prism', audioStyle: 'holy', glyph: '塔' },
    skills: [
      { mechanic: 'tether_link', vfxRecipeId: 'cbllt_s1_prism_beam_tether', n: 'Lưu Ly Nhất Quang', tagLabel: 'Buff SM/Tốc Đánh · Solo Tia Nhẹ', dmgSummary: 'Buff +24% SM & +20% Tốc đánh đồng minh (Solo: 55% Công)', shapeLabel: 'Tia lăng kính 3 màu', c: 16, cd: 7.0, d: 0.55, soloFallbackDmg: 0.55, range: 400, tetherDur: 6.5, supportPkg: { buffKey: 'cuubao_prism_atk', label: 'Lưu Ly Nhất Quang (+24% SM · +20% Tốc Đánh)', radius: 400, effects: { duration: 6.5, atkPct: 0.24, atkSpeedPct: 0.20 } }, desc: 'Chiếu tia lăng kính 3 màu nối đồng minh tăng Sức Mạnh & Tốc Đánh; khi đi một mình tự bắn tia sáng nhẹ vào kẻ địch.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'cbllt_s2_hex_purify_wave', n: 'Bảo Quang Tịnh Hóa', tagLabel: 'Giải Bất Lợi · Giảm Độc · Hồi MP', dmgSummary: '0% ST · Thanh tẩy bất lợi + Hồi MP toàn đội', shapeLabel: 'Vòng sáng lục giác dẹt', c: 18, cd: 8.5, d: 0, range: 380, aoeRadius: 380, cleanse: true, supportPkg: { buffKey: 'cuubao_purify', label: 'Bảo Quang Tịnh Hóa (Thanh tẩy · +MP)', radius: 380, cleanse: true, mpBase: 32, mpMaxPct: 0.10, effects: { duration: 4.5, moveSpeedPct: 0.14 } }, desc: 'Tỏa vòng sáng lục giác dẹt đẩy lùi khói xấu cùng ruy-băng gót chân, giải bất lợi/giảm độc và hồi Nội Lực cho đội.' },
      { mechanic: 'wall_barrier', vfxRecipeId: 'cbllt_s3_crystal_pillars_guard', n: 'Ngọc Trụ Chống Chọi', tagLabel: '3 Cột Pha Lê · Tăng Giáp/Kháng', dmgSummary: '0% ST · Chặn đạn + +28% Giáp & Kháng Phép đội', shapeLabel: '3 cột thủy tinh vòng cung', c: 22, cd: 10.0, d: 0, range: 320, wallWidth: 190, wallDur: 4.0, supportPkg: { buffKey: 'cuubao_pillars_def', label: 'Ngọc Trụ (+28% Giáp/Kháng)', radius: 360, shieldMult: 0.95, shieldDur: 4.0, effects: { duration: 4.5, defPct: 0.28, dmgReductionPct: 0.10 } }, desc: 'Dựng 3 cột thủy tinh vòng cung lóe vân tam giác chắn đạn địch, tăng Giáp & Kháng Phép cho cả đội.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'cbllt_s4_mirror_refract_split', n: 'Lưu Ly Phản Chiếu', tagLabel: 'Gương Tách 2 Tia · Phản ST', dmgSummary: '60% Công (2 mục tiêu) · Phản 22% ST nhẹ', shapeLabel: 'Gương pha lê tách 2 tia chéo', c: 22, cd: 8.5, d: 0.60, range: 380, width: 65, splitRefract2: true, reflectPct: 0.22, shieldDur: 3.5, enemyDebuff: { key: 'cuubao_weaken', duration: 4.0, enemyWeakenPct: 0.16 }, desc: 'Dựng mặt gương pha lê nghiêng tách tia sáng thành 2 tia chéo đánh 2 mục tiêu, kèm lớp phản sát thương nhẹ.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'cbllt_s5_chandelier_heal_rain', n: 'Thất Thải Hồi Sinh Vũ', tagLabel: 'Mưa Pha Lê · Hồi HP Liên Tục', dmgSummary: '0% ST · Vùng mưa kính màu hồi HP/s cho đội', shapeLabel: 'Đèn chùm pha lê vỡ kính màu', c: 28, cd: 12.0, d: 0, dotDur: 4.5, range: 360, aoeRadius: 215, zoneAllyHealMult: 1.05, supportPkg: { buffKey: 'cuubao_heal_rain', label: 'Thất Thải Hồi Sinh Vũ (HoT)', radius: 360, healMult: 1.15, hotMult: 0.65, effects: { duration: 4.5, healRecvPct: 0.14 } }, desc: 'Chuỗi hạt pha lê đổ xuống như đèn chùm vỡ hoa văn kính màu, hồi sinh lực liên tục cho toàn đội trong vùng.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'cbllt_s6_tower_octagram_shield', n: 'Cửu Bảo Hợp Quang', tagLabel: 'Tuyệt Kỹ · Bảo Tháp 9 Tầng', dmgSummary: '0% ST · Đẩy lùi địch · Khiên pha lê lớn · +30% SM đội', shapeLabel: 'Tháp 9 tầng + Sóng bát giác', c: 48, cd: 22.0, d: 0, range: 420, aoeRadius: 280, knockback: 115, cleanse: true, fullGuard: true, supportPkg: { buffKey: 'cuubao_octagram_ult', label: 'Cửu Bảo Hợp Quang (+30% SM · Khiên lớn)', radius: 440, cleanse: true, shieldBase: 180, shieldMult: 2.1, shieldDur: 6.0, healMult: 1.4, effects: { duration: 6.5, atkPct: 0.30, defPct: 0.22, immortal: true, immortalDur: 2.0 } }, desc: 'Hư ảnh Cửu Bảo Lưu Ly Tháp 9 tầng nổi sau đội sáng dần từ đáy lên đỉnh, phát sóng bát giác cầu vồng đẩy lùi địch, phủ khiên pha lê lớn và khuếch đại mạnh Sức Mạnh toàn đội.' },
    ],
    passives: [
      { n: 'Lưu Ly Bảo Thể', desc: '+220 Sinh Lực & +18 Phòng Thủ', bonuses: { hp: 220, def: 18 } },
      { n: 'Thất Bảo Linh Tuyền', desc: '+110 Nội Năng (tăng mạnh Khiên & Trị Liệu)', bonuses: { mp: 110 } },
    ],
  }),

  // ===== 6. THÁI CỰC ĐẠO MÔN — [Đỡ Đòn + Pháp Sư] =====
  buildFaction({
    id: 'thaicuc', n: 'Thái Cực Đạo Môn', element: 'Âm Dương', roleTag: 'Đỡ Đòn + Pháp Sư', mobaClass: 'Đỡ Đòn + Pháp Sư', archetype: 'tank_mage',
    sprite: 'hero_co_phong', weaponSprite: 'weapon_thaicuc',
    c: '#e0e0e0', d: 'Tường phản ngược đạn địch, song luân boomerang, kéo-đẩy đảo vị & bát quái hộ thân', rng: 1, basicRange: 265,
    baseStats: { baseHP: 212, baseMP: 122, baseAtk: 15, baseSkillAtk: 20, baseDef: 15, critRate: 7, critDmg: 155, moveSpeed: 152, attackSpeed: 0.94, armorPen: 0.12, lifeSteal: 0.04, dmgReduction: 0.15, attackRange: 265 },
    statGrowth: { hp: 30, mp: 15, atk: 3.3, skillAtk: 3.9, def: 1.9 },
    statRatings: { dmg: 68, surv: 91, cc: 88, mob: 43 },
    visualSignature: { motion: 'taiji_palm', coreColor: '#ffffff', rimColor: '#212121', particleColor: '#cfd8dc', particleShape: 'bagua_rune', audioStyle: 'dao', glyph: '太' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'tc_s1_ink_dot_parry_tap', n: 'Âm Dương Điểm Chỉ', tagLabel: 'Cận Chiến · Khựng Nhịp', dmgSummary: '145% Công · Khựng nhịp ngắn', shapeLabel: 'Bút lông chấm kép xoay ngược', c: 14, cd: 3.4, d: 1.45, stunDur: 0.55, s: 1.2, range: 175, aoeRadius: 165, coneDeg: 90, desc: 'Vệt bút lông đen-trắng quét ngắn thành dấu chấm kép xoay ngược trên ngực địch, gây sát thương nhanh và khựng nhịp ngắn.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'tc_s2_dual_yin_yang_helix', n: 'Lưỡng Nghi Tả Hữu', tagLabel: 'Xuyên Nhẹ · Giảm Công Địch', dmgSummary: '165% Công · Xuyên thẳng · Giảm 18% ST địch', shapeLabel: 'Sương trắng mực đen xoắn kép', c: 16, cd: 5.0, d: 1.65, s: 1.5, range: 350, width: 58, enemyDebuff: { key: 'thaicuc_yin_weaken', duration: 4.0, enemyWeakenPct: 0.18 }, desc: 'Đẩy chưởng phóng dải sương trắng và dải mực đen xoắn ốc kép đuổi nhau, gây sát thương xuyên nhẹ và giảm sát thương địch gây ra.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'tc_s3_mirror_water_counter', n: 'Tứ Tượng Chuyển Hóa', tagLabel: 'Gương Nước · Khiên Phản Đòn', dmgSummary: 'Khiên 16% HP · Phản 30% ST · Giảm ST 1 nhịp', shapeLabel: 'Gương nước đen-trắng phản mũi tên', c: 20, cd: 8.5, d: 1.15, range: 170, aoeRadius: 165, shieldPct: 0.16, shieldDur: 4.0, reflectPct: 0.30, fullGuard: true, novaDmg: true, desc: 'Mở gương nước tròn nửa đen nửa trắng trước tay; đòn địch chạm vào hóa gợn mực hất ngược, tạo khiên phản đòn và giảm sát thương nhận.' },
      { mechanic: 'volley_fan', vfxRecipeId: 'tc_s4_8_jade_needles_converge', n: 'Bát Quái Phi Châm', tagLabel: '8 Phi Châm · Chụm Đích', dmgSummary: '215% Công (đa tia) · Làm chậm ngắn', shapeLabel: '8 phi châm xòe quạt chụm chân', c: 24, cd: 7.5, d: 2.15, fanCount: 6, coneDeg: 54, s: 1.8, range: 360, desc: 'Tám phi châm ngọc xòe nan quạt rồi phóng lệch pha từng cặp đối diện chụm vào chân địch, gây sát thương đa tia và làm chậm ngắn.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'tc_s5_s_curve_ink_gather', n: 'Thái Cực Dẫn Khí', tagLabel: 'Dòng Mực Chữ S · Gom Quái', dmgSummary: '185% Công · Gom về tâm + Khống chế ngắn', shapeLabel: 'Dòng mực chữ S gom tâm', c: 26, cd: 9.5, d: 1.85, s: 2.0, stunDur: 0.75, pullDir: 'in', range: 320, aoeRadius: 205, desc: 'Dòng mực tàu chạy vòng quanh chân địch gom chúng trượt êm theo quỹ đạo chữ S về tâm rồi tách nhẹ, gây khống chế ngắn và sát thương vừa.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'tc_s6_ink_pond_twin_fish', n: 'Càn Khôn Nghịch Chuyển', tagLabel: 'Tuyệt Kỹ · Ao Thủy Mặc Song Ngư', dmgSummary: '310% Công theo nhịp · Làm chậm mạnh + Phản 25% ST', shapeLabel: 'Thảm thủy mặc + Cặp cá Âm Dương', c: 48, cd: 20.0, d: 3.10, dotDur: 4.2, s: 3.2, reflectPct: 0.25, range: 310, aoeRadius: 225, desc: 'Thảm thủy mặc loang trên mặt đất xoay cặp cá Âm-Dương dâng sóng mực, làm chậm mạnh, phản một phần sát thương và gây sát thương theo nhịp.' },
    ],
    passives: [
      { n: 'Âm Dương Điều Hòa', desc: '+160 Sinh Lực, +55 Nội Năng & +15 Phòng Thủ', bonuses: { hp: 160, mp: 55, def: 15 } },
      { n: 'Tá Lực Đả Lực', desc: '+16 Nội Công & +6% Bạo Kích', bonuses: { skillAtk: 16, crit: 6 } },
    ],
  }),

  // ===== 7. HÀN BĂNG TUYẾT CUNG — [AD / Xạ Thủ Thuần] =====
  buildFaction({
    id: 'hanbang', n: 'Hàn Băng Tuyết Cung', element: 'Băng', roleTag: 'AD / Xạ Thủ Thuần', mobaClass: 'AD / Xạ Thủ Thuần', archetype: 'pure_ad',
    sprite: 'hero_bang_tuyet', weaponSprite: 'weapon_hanbang',
    c: '#80deea', d: 'Xạ thủ chủ lực tầm xa: cường hóa tên băng đóng băng đòn 3, 5 mũi rẽ quạt, nhảy lùi thả bẫy & tiễn xuyên bản đồ', rng: 1, basicRange: 375,
    baseStats: { baseHP: 132, baseMP: 112, baseAtk: 24, baseSkillAtk: 22, baseDef: 6, critRate: 16, critDmg: 186, moveSpeed: 164, attackSpeed: 1.24, armorPen: 0.22, lifeSteal: 0.03, dmgReduction: 0.02, attackRange: 375 },
    statGrowth: { hp: 17, mp: 14, atk: 4.7, skillAtk: 4.2, def: 0.85 },
    statRatings: { dmg: 94, surv: 41, cc: 82, mob: 68 },
    visualSignature: { motion: 'frost_thrust', coreColor: '#e0f7fa', rimColor: '#00acc1', particleColor: '#b3e5fc', particleShape: 'snowflake', audioStyle: 'ice', glyph: '冰' },
    skills: [
      { mechanic: 'line_pierce', vfxRecipeId: 'hb_s1_frost_arrow_shatter_fan', n: 'Sương Tinh Liên Tiễn', tagLabel: 'Xuyên Quạt 5 Dằm · Làm Chậm', dmgSummary: '160% Công · Vỡ 5 dằm sau lưng + Làm chậm nhẹ', shapeLabel: 'Tên băng vỡ quạt 5 tinh thể', c: 14, cd: 3.6, d: 1.60, s: 1.6, range: 410, width: 64, desc: 'Kéo dây cung sương lạnh bắn tên băng vỡ thành 5 dằm tinh thể hình quạt sau lưng mục tiêu, gây sát thương đơn xuyên quạt và làm chậm nhẹ.' },
      { mechanic: 'summon_or_trap', vfxRecipeId: 'hb_s2_backstep_snowflake_trap', n: 'Tuyết Điệp Thoái Bộ', tagLabel: 'Lùi Kiting · Bẫy Bông Tuyết', dmgSummary: '150% Công · Lùi giữ khoảng cách + Bẫy băng làm chậm', shapeLabel: 'Trượt lùi + Bẫy bông tuyết 6 cánh', c: 18, cd: 8.0, d: 1.50, s: 2.4, range: 210, jumpBackDist: 185, trapRadius: 80, aoeRadius: 125, trapDur: 10.0, desc: 'Bắn cắm đất trượt lùi ra sau giữ khoảng cách, tại chỗ cũ nở bẫy bông tuyết 6 cánh nổ làm chậm kẻ địch giẫm lên.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'hb_s3_ground_ice_spike_root', n: 'Hàn Băng Khóa Cước', tagLabel: 'Gai Băng Sát Đất · Trói Chân', dmgSummary: '155% Công · Trói chân / Đóng băng ngắn', shapeLabel: 'Mũi tên lướt cỏ mọc gai băng', c: 18, cd: 7.5, d: 1.55, rootDur: 1.5, s: 2.0, range: 390, width: 52, desc: 'Mũi tên lướt sát cỏ mọc hàng gai băng dọc lối đi khóa chặt gót địch trong khối băng răng cưa, gây sát thương vừa và trói chân ngắn.' },
      { mechanic: 'volley_fan', vfxRecipeId: 'hb_s4_ice_prism_3way_split', n: 'Kính Tuyết Tán Xạ', tagLabel: 'Gương Băng · 3 Tia Khúc Xạ', dmgSummary: '235% Công · 3 tia tầm xa diện rộng', shapeLabel: 'Gương băng phẳng tách 3 tia', c: 22, cd: 6.5, d: 2.35, fanCount: 3, coneDeg: 40, s: 1.4, range: 440, desc: 'Dựng tấm gương băng phẳng trước mặt; mũi tên bay xuyên tách làm 3 đường khúc xạ xòe góc tấn công tầm xa diện rộng.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'hb_s5_snow_funnel_frost_zone', n: 'Băng Vực Vô Thanh', tagLabel: 'Phễu Gió Tuyết · Kéo Tâm', dmgSummary: '240% Công theo nhịp · Kéo nhẹ vào tâm + Làm chậm sâu', shapeLabel: 'Phễu gió tuyết + Bông tuyết phẳng', c: 26, cd: 10.5, d: 2.40, dotDur: 3.8, s: 2.8, pullDir: 'in', range: 400, aoeRadius: 195, desc: 'Triệu vòng xoáy gió tuyết hình phễu thấp kèm bông tuyết phẳng rơi, đóng sương kéo nhẹ kẻ địch vào tâm, làm chậm sâu và gây sát thương theo nhịp.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'hb_s6_glacial_lance_diamond_burst', n: 'Tuyệt Thế Băng Phách Tiễn', tagLabel: 'Tuyệt Kỹ · Thương Băng Pha Lê', dmgSummary: '375% Công xuyên thẳng · Đóng băng ngắn mục tiêu chính', shapeLabel: 'Thương băng pha lê + Nổ bụi kim cương', c: 48, cd: 19.5, d: 3.75, stunDur: 1.2, s: 2.6, range: 640, width: 78, armorPenBonus: 0.30, snipeScale: true, desc: 'Nạp và phóng Thương Băng Pha Lê kèm 2 tinh thể xoay quanh trục rạch đường băng chói rồi nổ bụi tuyết kim cương, gây sát thương xuyên thẳng cực mạnh.' },
    ],
    passives: [
      { n: 'Băng Tâm Ngọc Cốt', desc: '+22 Công & +10% Bạo Kích', bonuses: { atk: 22, crit: 10 } },
      { n: 'Hàn Sương Hộ Thể', desc: '+18 Tốc Độ & +45 Nội Năng', bonuses: { spd: 18, mp: 45 } },
    ],
  }),

  // ===== 8. CỬU TIÊU LÔI ĐIỆN — [Pháp Sư + Sát Thủ] =====
  buildFaction({
    id: 'cuutieuloi', n: 'Cửu Tiêu Lôi Điện', element: 'Lôi', roleTag: 'Pháp Sư + Sát Thủ', mobaClass: 'Pháp Sư + Sát Thủ', archetype: 'mage_assassin',
    sprite: 'hero_thanh_van', weaponSprite: 'weapon_cuutieuloi',
    c: '#b388ff', d: 'Phong cách Tulen: bắn 3 tia tích cầu sét, lướt điện, sét giật chuỗi 5 mục tiêu & lôi điểu khóa mệnh', rng: 1, basicRange: 345,
    baseStats: { baseHP: 134, baseMP: 124, baseAtk: 14, baseSkillAtk: 26, baseDef: 6, critRate: 15, critDmg: 186, moveSpeed: 180, attackSpeed: 1.18, armorPen: 0.22, lifeSteal: 0.02, dmgReduction: 0.02, attackRange: 345 },
    statGrowth: { hp: 18, mp: 16, atk: 3.0, skillAtk: 4.8, def: 0.8 },
    statRatings: { dmg: 95, surv: 45, cc: 70, mob: 90 },
    visualSignature: { motion: 'thunder_snap', coreColor: '#ffffff', rimColor: '#7c4dff', particleColor: '#40c4ff', particleShape: 'spark', audioStyle: 'thunder', glyph: '雷' },
    skills: [
      { mechanic: 'chain_bounce', vfxRecipeId: 'ct_s1_spark_bolt_arc_jump', n: 'Tử Tiêu Điện Tiễn', tagLabel: 'Tia Tĩnh Điện · Lan 2 Đích', dmgSummary: '160% Công · Nhảy hồ quang sang 2 kẻ cạnh bên', shapeLabel: 'Tia điện tách nhánh nhảy 2 đích', c: 14, cd: 3.5, d: 1.60, chainCount: 3, range: 380, desc: 'Phóng tia tĩnh điện mảnh tách nhánh lách tách hai bên, chạm đích nhảy hồ quang sang 2 kẻ cạnh bên.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'ct_s2_zigzag_lightning_blink', n: 'Lôi Bộ Biến Hình', tagLabel: 'Lướt Tia Sét Zíc-Zắc', dmgSummary: '150% Công · Lướt cơ động + Giật điện dọc đường', shapeLabel: 'Tia sét zíc-zắc + Bóng tĩnh điện 0.25s', c: 18, cd: 6.5, d: 1.50, s: 1.6, range: 245, dashDist: 240, desc: 'Toàn thân hóa tia sét zíc-zắc mỏng đâm ngang điểm đến, lưu bóng tĩnh điện rung giật 0.25s và gây sát thương điện trên đường lướt.' },
      { mechanic: 'chain_bounce', vfxRecipeId: 'ct_s3_jitter_chain_lightning', n: 'Lôi Liên Xích Sét', tagLabel: 'Xích Sét Giật · 4 Mục Tiêu', dmgSummary: '195% Công nảy chuỗi 4 mục tiêu · Khựng ngắn', shapeLabel: 'Xích hồ quang bẻ khúc ngẫu nhiên', c: 20, cd: 7.0, d: 1.95, chainCount: 4, stunDur: 0.45, s: 1.4, range: 390, desc: 'Sợi xích hồ quang sống động bẻ khúc ngẫu nhiên mỗi khung hình nối giật chuỗi qua 4 mục tiêu và gây khựng ngắn.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'ct_s4_4_tesla_orb_retaliate', n: 'Lôi Giáp Cảm Ứng', tagLabel: '4 Quả Cầu Điện · Phản Giật', dmgSummary: 'Khiên 14% HP · 4 cầu điện quay phản 28% ST', shapeLabel: '4 cầu tĩnh điện quay lệch trục vai', c: 24, cd: 9.5, d: 1.65, range: 155, aoeRadius: 155, shieldPct: 0.14, shieldDur: 4.5, reflectPct: 0.28, orbitCount: 4, orbitVfxRecipeId: 'ct_s4_4_tesla_orb_retaliate', desc: 'Bốn quả cầu điện nhỏ quay lệch trục trên vai tạo khiên mỏng, tự phóng hồ quang giật ngược kẻ tấn công.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'ct_s5_storm_cloud_3_bolts', n: 'Lôi Vân Tụ Điện', tagLabel: 'Mây Giông · 3 Cột Sét · Phá Kháng', dmgSummary: '260% Công (3 đợt sét) · Giảm Giáp/Kháng Phép', shapeLabel: 'Cụm mây giông thả 3 cột sét lệch', c: 28, cd: 10.0, d: 2.60, waveCount: 3, waveSpan: 165, waveRadius: 110, range: 410, armorBreakDur: 4.0, enemyDebuff: { key: 'cuutieu_resist_shred', duration: 4.0, enemyVulnerablePct: 0.14 }, desc: 'Treo cụm mây giông tím-lam trên đầu đám địch thả 3 cột sét mảnh bất quy tắc xuống các điểm lệch nhau, gây sát thương 3 đợt và giảm nhẹ Kháng/Giáp.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'ct_s6_heaven_spear_lightning_grid', n: 'Cửu Tiêu Thần Lôi Giáng', tagLabel: 'Tuyệt Kỹ · Thương Sét Rễ Cây', dmgSummary: '380% Công AoE bộc phá · Choáng ngắn', shapeLabel: 'Mây giông mở khe → Thương sét + Lưới điện', c: 48, cd: 19.0, d: 3.80, stunDur: 1.1, s: 2.2, range: 430, aoeRadius: 205, armorPenBonus: 0.28, desc: 'Cụm mây giông mở khe tím giáng mũi thương sét phân nhánh rễ cây hằn lưới hồ quang cháy xanh, gây sát thương bộc phá AoE cao và choáng ngắn.' },
    ],
    passives: [
      { n: 'Lôi Điện Thần Tốc', desc: '+26 Tốc Độ & +9% Bạo Kích', bonuses: { spd: 26, crit: 9 } },
      { n: 'Cửu Tiêu Lôi Tâm', desc: '+22 Nội Công', bonuses: { skillAtk: 22 } },
    ],
  }),

  // ===== 9. VẠN ĐỘC GIÁO — [Pháp Sư + AD] (0 GROUND_ZONE! 100% ĐA DẠNG!) =====
  buildFaction({
    id: 'vandoc', n: 'Vạn Độc Giáo', element: 'Độc', roleTag: 'Pháp Sư + AD', mobaClass: 'Pháp Sư + AD', archetype: 'mage_ad',
    sprite: 'hero_u_lan', weaponSprite: 'weapon_vandoc',
    c: '#76ff03', d: 'Tích tầng Kịch Độc liên thanh, phun quạt hơi độc, độc xà nảy chuỗi, đặt ổ bẫy cổ trùng & kích nổ Sát Thương Chuẩn', rng: 1, basicRange: 345,
    baseStats: { baseHP: 156, baseMP: 124, baseAtk: 18, baseSkillAtk: 23, baseDef: 8, critRate: 11, critDmg: 168, moveSpeed: 160, attackSpeed: 1.14, armorPen: 0.22, lifeSteal: 0.05, dmgReduction: 0.04, attackRange: 345 },
    statGrowth: { hp: 21, mp: 16, atk: 3.7, skillAtk: 4.3, def: 1.1 },
    statRatings: { dmg: 89, surv: 64, cc: 81, mob: 56 },
    visualSignature: { motion: 'poison_cast', coreColor: '#ccff90', rimColor: '#6a1b9a', particleColor: '#76ff03', particleShape: 'poison_drop', audioStyle: 'poison', glyph: '毒' },
    skills: [
      { mechanic: 'line_pierce', vfxRecipeId: 'vd_s1_acid_droplet_stream', n: 'Bích Độc Phun Tiễn', tagLabel: 'Giọt Độc · Cộng Dồn DoT', dmgSummary: '145% Công · Cộng dồn tầng Độc bào mòn', shapeLabel: 'Luồng giọt độc lượn + Bong bóng', c: 14, cd: 3.4, d: 1.45, range: 370, width: 56, stackTag: 'poison', stackApply: 1, desc: 'Đầu trượng phun luồng giọt chất lỏng độc bay lượn không đều kèm bong bóng bám vỡ, gây sát thương nhanh và cộng dồn Độc DoT.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'vd_s2_organic_swamp_miasma', n: 'Độc Vụ Đầm Lầy', tagLabel: 'Khói Đầm Lầy · DoT + Chậm', dmgSummary: '195% Công vùng độc · Làm chậm nhẹ + Cộng dồn Độc', shapeLabel: 'Bình độc vỡ loang khói hữu cơ', c: 18, cd: 7.5, d: 1.95, dotDur: 4.0, s: 1.9, range: 350, aoeRadius: 185, stackTag: 'poison', stackApply: 1, desc: 'Bình thuốc lăn vỡ loang thành nhiều đám khói hữu cơ chồng lớp cùng bong bóng lục phồng vỡ tự nhiên, gây sát thương độc theo giây và làm chậm nhẹ.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'vd_s3_serpent_s_wave_bite', n: 'Xà Ảnh Cắn Trộm', tagLabel: 'Xà Ảnh Uốn Chữ S · Giảm Hồi HP', dmgSummary: '180% Công · +2 tầng Độc · Giảm hồi máu địch 4s', shapeLabel: 'Rắn độc uốn sóng chữ S há nanh', c: 20, cd: 7.0, d: 1.80, range: 380, width: 64, stackTag: 'poison', stackApply: 2, healReduceDur: 4.0, desc: 'Phóng Xà Ảnh lục-tím uốn sóng chữ S trượt sát cỏ, há nanh tím đớp rồi quấn tan thành khói lục, gây Độc mạnh và giảm nhẹ hồi máu địch.' },
      { mechanic: 'tether_link', vfxRecipeId: 'vd_s4_3_venom_bugs_orbit', n: 'Thiên Cổ Phệ Tâm', tagLabel: '3 Thiên Cổ · Hút MP/HP', dmgSummary: '205% Công theo nhịp · Hút nhẹ MP & hồi nhẹ HP', shapeLabel: '3 bọ cổ độc xoắn quanh ngực địch', c: 24, cd: 9.0, d: 2.05, range: 360, tetherEnemy: true, tetherDur: 3.2, lifesteal: 0.22, mpRefundPerHit: 8, stackTag: 'poison', stackApply: 1, desc: 'Ba con Thiên Cổ ánh tím-lục bay xoắn quanh ngực địch, mỗi nhịp bào mòn tóe khói tím giúp hút nhẹ Nội Năng và hồi nhẹ Sinh Lực.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'vd_s5_corrosive_sludge_melt', n: 'Dị Độc Phá Giáp', tagLabel: 'Chất Nhờn Ăn Mòn · Phá Giáp/Kháng', dmgSummary: '215% Công · Giảm Giáp & Kháng Phép địch 4.5s', shapeLabel: 'Tia chất nhờn tím chảy ăn mòn giáp', c: 26, cd: 9.0, d: 2.15, range: 390, aoeRadius: 165, armorBreakDur: 4.5, stackTag: 'poison', stackApply: 1, enemyDebuff: { key: 'vandoc_corrode', duration: 4.5, enemyVulnerablePct: 0.16 }, desc: 'Tia chất nhờn tím đậm bắn vỡ vẩy chảy dọc chân địch làm mờ hào quang phòng ngự, giảm Giáp & Kháng Phép và gây sát thương độc vừa.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'vd_s6_3_swamp_pits_serpent_vortex', n: 'Vạn Độc Thực Nhật', tagLabel: 'Tuyệt Kỹ · 3 Hố Đầm Lầy + Kích Nổ Độc', dmgSummary: '325% Công AoE + Kích nổ toàn bộ tầng Độc + Vùng DoT 4.5s', shapeLabel: '3 miệng hố đầm lầy + Xoáy đàn rắn độc', c: 48, cd: 19.5, d: 3.25, s: 2.2, range: 390, aoeRadius: 225, stackTag: 'poison', stackDetonate: true, spawnZoneDur: 4.5, desc: 'Cắm trượng mở 3 miệng hố đầm lầy sôi bất đối xứng, vọt xúc tu khói độc cùng đàn Xà Ảnh cuộn vòng xoáy gây vùng AoE DoT lớn và kích nổ toàn bộ cộng dồn Độc.' },
    ],
    passives: [
      { n: 'Bách Độc Bất Xâm', desc: '+150 Sinh Lực & +12 Phòng Thủ', bonuses: { hp: 150, def: 12 } },
      { n: 'Cổ Độc Thấm Xương', desc: '+22 Nội Công', bonuses: { skillAtk: 22 } },
    ],
  }),

  // ===== 10. HUYẾT SÁT MA TÔNG — [Đấu Sĩ + Sát Thủ] =====
  buildFaction({
    id: 'huyetsat', n: 'Huyết Sát Ma Tông', element: 'Huyết', roleTag: 'Đấu Sĩ + Sát Thủ', mobaClass: 'Đấu Sĩ + Sát Thủ', archetype: 'fighter_assassin',
    sprite: 'hero_xich_diem', weaponSprite: 'weapon_huyetsat',
    c: '#ff1744', d: 'Boomerang huyết đao, xích máu kéo áp sát, cuồng trảm hút máu, hiến huyết & trảm quyết hồi máu', rng: 0, basicRange: 145, basicAimType: 'cone',
    baseStats: { baseHP: 194, baseMP: 74, baseAtk: 25, baseSkillAtk: 16, baseDef: 9, critRate: 14, critDmg: 186, moveSpeed: 172, attackSpeed: 1.14, armorPen: 0.22, lifeSteal: 0.14, dmgReduction: 0.06, attackRange: 145 },
    statGrowth: { hp: 27, mp: 9, atk: 4.7, skillAtk: 3.2, def: 1.2 },
    statRatings: { dmg: 93, surv: 77, cc: 55, mob: 80 },
    visualSignature: { motion: 'blood_cleave', coreColor: '#ff8a80', rimColor: '#b71c1c', particleColor: '#ff1744', particleShape: 'blood_drop', audioStyle: 'blood', glyph: '血' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'hs_s1_viscous_blood_arc', n: 'Huyết Nhận Trảm', tagLabel: 'Cận Chiến · Chảy Máu', dmgSummary: '165% Công · Gây chảy máu nhẹ + Hút máu', shapeLabel: 'Dải máu sánh đặc cong ngoằn ngoèo', c: 12, cd: 3.4, d: 1.65, range: 165, aoeRadius: 160, coneDeg: 115, lifesteal: 0.12, stackTag: 'bleed', stackApply: 1, desc: 'Đao chém dải máu sánh đặc cong ngoằn ngoèo kèm giọt máu văng ngược hướng, gây sát thương cận chiến và chảy máu nhẹ.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'hs_s2_crimson_mist_dash_recall', n: 'Huyết Vụ Đột Kích', tagLabel: 'Lướt Sương Đỏ · Hồi HP Trúng Đích', dmgSummary: '160% Công · Lướt áp sát + Hút 22% HP khi trúng', shapeLabel: 'Sương đỏ lao tới → Giọt máu hút về đao', c: 16, cd: 6.5, d: 1.60, range: 245, dashDist: 240, lifesteal: 0.22, desc: 'Thân tan thành vệt sương đỏ lao nhanh áp sát, giọt máu lơ lửng hút vút ngược về lưng đao giúp hồi nhẹ HP khi trúng đích.' },
      { mechanic: 'tether_link', vfxRecipeId: 'hs_s3_2_barbed_drain_chains', n: 'Thực Huyết Liên Tỏa', tagLabel: '2 Xích Gai Đỏ · Rút Máu + Chậm', dmgSummary: '195% Công theo nhịp · Hút 45% HP + Làm chậm nhẹ', shapeLabel: '2 sợi xích gai ghim địch rút hạt sáng đỏ', c: 18, cd: 8.0, d: 1.95, s: 2.0, range: 300, tetherEnemy: true, tetherDur: 3.0, lifesteal: 0.45, desc: 'Phóng 2 sợi xích gai đỏ ghim vào địch, từng hạt sáng đỏ chạy dọc xích ngược về tim giúp rút máu liên tục và làm chậm nhẹ.' },
      { mechanic: 'aa_steroid', vfxRecipeId: 'hs_s4_blood_flame_pulse_aura', n: 'Hiến Tế Cuồng Huyết', tagLabel: 'Hiến 5% HP (Giữ ≥15%) · Tăng SM + Hút HP', dmgSummary: 'Tốn 5% HP hiện tại → +35% Tốc đánh · +24% SM · +25% Hút HP', shapeLabel: 'Cột hơi đỏ cuộn cánh tay chớp nhịp tim', c: 16, cd: 10.0, d: 1.35, range: 150, hpSacrificePct: 0.05, steroidDur: 5.0, atkSpdBonus: 0.35, bonusDmgMult: 0.24, lifesteal: 0.25, supportPkg: { buffKey: 'huyetsat_blood_frenzy', label: 'Cuồng Huyết (+20% SM · +25% Hút HP)', radius: 120, effects: { duration: 5.0, atkPct: 0.20, lifeStealPct: 0.25 } }, desc: 'Cột hơi đỏ sẫm uốn quanh cánh tay & vũ khí chớp nhịp tim, tiêu hao nhẹ 5% HP hiện tại (luôn giữ >= 15% HP) đổi lấy tăng Sức Mạnh và Hút Máu.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'hs_s5_5_asym_blood_spikes', n: 'Huyết Hải Phun Trào', tagLabel: '5 Gai Máu Xiên · Hồi HP Theo Mục Tiêu', dmgSummary: '245% Công AoE · Hất nhẹ · Hồi 8% HP mất mỗi đích trúng', shapeLabel: 'Khe đất rực đỏ trồi 5 gai máu bất đối xứng', c: 24, cd: 9.5, d: 2.45, s: 1.5, knockback: 60, range: 260, aoeRadius: 185, missingHpHealPerHit: 0.08, lifesteal: 0.14, desc: 'Mặt đất rách khe rực đỏ trồi 5 cột gai máu nhọn bất đối xứng rồi vỡ thành mưa giọt chảy ngược, gây sát thương AoE, hất nhẹ và hồi HP theo số mục tiêu trúng.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'hs_s6_blood_moon_twin_crescent', n: 'Tu La Huyết Nguyệt', tagLabel: 'Tuyệt Kỹ · Trăng Khuyết Huyết Đỏ', dmgSummary: '375% Công + 16% HP đã mất · Hút 35% HP lớn', shapeLabel: 'Trăng khuyết huyết đỏ + Trăng liềm xoáy đôi', c: 46, cd: 18.5, d: 3.75, range: 250, aoeRadius: 195, lifesteal: 0.35, executeMissingPct: 0.16, healOnKillPct: 0.18, desc: 'Hiện vầng Trăng Khuyết Huyết Đỏ xoay nghiêng trên cao, đòn chém vẽ trăng lưỡi liềm xoáy đôi hút tinh huyết thành dòng chảy cuộn vào thân gây ST bùng nổ và Hút HP lớn.' },
    ],
    passives: [
      { n: 'Huyết Sát Ma Thể', desc: '+22 Công Vật Lý & +150 Sinh Lực', bonuses: { atk: 22, hp: 150 } },
      { n: 'Cuồng Huyết Bạo Phát', desc: '+10% Bạo Kích', bonuses: { crit: 10 } },
    ],
  }),

  // ===== 11. THANH PHONG TIÊU DAO PHÁI — [AD + Sát Thủ] =====
  buildFaction({
    id: 'thanhphong', n: 'Thanh Phong Tiêu Dao Phái', element: 'Phong', roleTag: 'AD + Sát Thủ', mobaClass: 'AD + Sát Thủ', archetype: 'ad_assassin',
    sprite: 'hero_co_phong', weaponSprite: 'weapon_thanhphong',
    c: '#64ffda', d: 'Phong cách Hayate: vừa di chuyển vừa bắn liên xạ 7 lưỡi gió, lướt bắn kép, tường gió đẩy lùi & bão phi tiêu', rng: 1, basicRange: 355,
    baseStats: { baseHP: 140, baseMP: 112, baseAtk: 22, baseSkillAtk: 20, baseDef: 7, critRate: 15, critDmg: 180, moveSpeed: 192, attackSpeed: 1.24, armorPen: 0.16, lifeSteal: 0.03, dmgReduction: 0.03, attackRange: 355 },
    statGrowth: { hp: 18, mp: 14, atk: 4.3, skillAtk: 3.9, def: 0.9 },
    statRatings: { dmg: 87, surv: 51, cc: 69, mob: 96 },
    visualSignature: { motion: 'fan_sweep', coreColor: '#e0f2f1', rimColor: '#00bfa5', particleColor: '#64ffda', particleShape: 'wind_blade', audioStyle: 'wind', glyph: '風' },
    skills: [
      { mechanic: 'line_pierce', vfxRecipeId: 'tp_s1_twin_wind_crescents', n: 'Thanh Phong Phiến Nhẫn', tagLabel: '2 Nhịp Xuyên Thẳng', dmgSummary: '165% Công (2 nhịp) · Cặp cánh gió đan nhau xuyên thẳng', shapeLabel: 'Cặp cánh gió xoay lượn đan nhau', c: 14, cd: 3.6, d: 1.65, multiHit: 2, range: 390, width: 62, desc: 'Cặp cánh gió mỏng hình cung không đều xoay lượn đan nhau dọc đường bay rồi bẻ ngoặt nhẹ khi xuyên địch, gây 2 nhịp sát thương xuyên thẳng.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'tp_s2_pinwheel_bamboo_slide', n: 'Đạp Vân Hoán Vị', tagLabel: 'Lướt Xuyên · Tăng Né Ngắn', dmgSummary: '145% Công · Lướt xuyên mục tiêu + Tăng né tránh cực ngắn', shapeLabel: 'Chong chóng gió dưới chân + Lá trúc cuộn', c: 16, cd: 6.5, d: 1.45, range: 245, dashDist: 240, dodgeBonusPct: 22, desc: 'Chong chóng gió xoáy dưới chân đẩy thân nghiêng trượt nhanh xuyên qua địch kèm lá trúc cuộn vòng, tăng né tránh cực ngắn.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'tp_s3_jade_wind_ribbon_haste', n: 'Thuận Phong Trợ Lực', tagLabel: 'Lụa Gió Ngọc · Buff Tốc + Khiên', dmgSummary: '0% ST · +24% Tốc Chạy & +22% Tốc Đánh + Khiên gió 12% HP', shapeLabel: 'Dải lụa gió ngọc luồn lưng & gót chân', c: 18, cd: 8.5, d: 0, range: 360, aoeRadius: 360, shieldPct: 0.12, shieldDur: 4.5, supportPkg: { buffKey: 'thanhphong_wind_haste', label: 'Thuận Phong (+24% Tốc Chạy · +22% Tốc Đánh)', radius: 360, shieldMaxHpPct: 0.12, shieldDur: 4.5, effects: { duration: 4.5, moveSpeedPct: 0.24, atkSpeedPct: 0.22 } }, desc: 'Dải lụa gió ngọc luồn quanh lưng và gót đồng minh phía trước (hoặc bản thân khi solo), tăng tốc độ di chuyển, tốc đánh và phủ khiên gió mỏng.' },
      { mechanic: 'boomerang', vfxRecipeId: 'tp_s4_bamboo_fan_boomerang', n: 'Toái Phong Hồi Hoàn', tagLabel: 'Quạt Boomerang · Đẩy Đi / Kéo Về', dmgSummary: '210% Công 2 chiều · Lượt đi đẩy nhẹ, lượt về kéo lại gần', shapeLabel: 'Quạt lá trúc bay vòng Boomerang hạt đậu', c: 22, cd: 7.5, d: 2.10, s: 1.6, range: 360, knockback: 45, pullOnReturn: true, desc: 'Phóng quạt lá trúc gió ngọc bích bay vòng Boomerang hình hạt đậu: lượt đi xẻ ngang đẩy nhẹ, lượt về kéo nhẹ địch lại gần.' },
      { mechanic: 'cone_slash', vfxRecipeId: 'tp_s5_3d_bamboo_leaf_cone', n: 'Trúc Diệp Loạn Vũ', tagLabel: 'Quạt Lá Trúc 3D · Đẩy Lùi Nhẹ', dmgSummary: '235% Công hình quạt · Đẩy lùi nhẹ', shapeLabel: 'Lốc dẹt lá trúc lật mặt 3D hình nón', c: 26, cd: 8.5, d: 2.35, s: 1.5, knockback: 75, range: 265, aoeRadius: 255, coneDeg: 115, desc: 'Lốc dẹt mang hàng chục lá trúc xoay lật mặt giả 3D quét dọc hình nón rộng, gây sát thương diện quạt và đẩy lùi nhẹ.' },
      { mechanic: 'untargetable_slash', vfxRecipeId: 'tp_s6_3_petal_tornado_trio', n: 'Tiêu Dao Cửu Phong', tagLabel: 'Tuyệt Kỹ · 3 Lốc Xoáy Hoa Sen · Phá Đạn', dmgSummary: '365% Công đa lốc · Hất tung ngắn + Phá/thổi lệch đạn địch', shapeLabel: '3 lốc xoáy hình phễu chạy hoa sen 3 cánh', c: 46, cd: 18.5, d: 3.65, stunDur: 0.85, s: 2.0, range: 260, aoeRadius: 230, deflectBullets: true, desc: 'Lơ lửng xoay một vòng triệu 3 lốc xoáy hình phễu cao uốn cong chạy theo đường hoa sen 3 cánh, hất tung ngắn, gây sát thương đa lốc và phá lệch đạn địch.' },
    ],
    passives: [
      { n: 'Tiêu Dao Thân Pháp', desc: '+32 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 32, crit: 6 } },
      { n: 'Thanh Phong Linh Khí', desc: '+18 Công & +45 Nội Năng', bonuses: { atk: 18, mp: 45 } },
    ],
  }),

  // ===== 12. KIM CƯƠNG TỰ (THỂ TU) — [Đỡ Đòn Thuần] =====
  buildFaction({
    id: 'kimcuong', n: 'Kim Cương Tự (Thể Tu)', element: 'Phật Quang', roleTag: 'Đỡ Đòn Thuần', mobaClass: 'Đỡ Đòn Thuần', archetype: 'pure_tank',
    sprite: 'hero_xich_diem', weaponSprite: 'weapon_kimcuong',
    c: '#ffca28', d: 'Tường thép bất hoại: ủi hất tung, khiêu khích Sư Tử Hống, Kim Chung Tráo phản đòn, tường chắn đạn & Như Lai Thần Chưởng', rng: 0, basicRange: 130, basicAimType: 'cone',
    baseStats: { baseHP: 254, baseMP: 92, baseAtk: 14, baseSkillAtk: 13, baseDef: 19, critRate: 5, critDmg: 145, moveSpeed: 142, attackSpeed: 0.86, armorPen: 0.08, lifeSteal: 0.03, dmgReduction: 0.22, attackRange: 130 },
    statGrowth: { hp: 37, mp: 11, atk: 2.9, skillAtk: 2.6, def: 2.5 },
    statRatings: { dmg: 52, surv: 98, cc: 90, mob: 35 },
    visualSignature: { motion: 'buddha_palm', coreColor: '#fff9c4', rimColor: '#ff8f00', particleColor: '#ffd740', particleShape: 'lotus', audioStyle: 'bell', glyph: '佛' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'kc_s1_bronze_palm_shock', n: 'Kim Cương Quyền Ấn', tagLabel: 'Chưởng Đồng · Đẩy Nhẹ', dmgSummary: '130% Công + 5% HP tối đa · Đẩy nhẹ', shapeLabel: 'Ấn bàn tay vàng đồng + Sóng vuông bo góc', c: 12, cd: 3.6, d: 1.30, maxHpDmgPct: 0.05, range: 165, aoeRadius: 155, coneDeg: 100, knockback: 65, desc: 'Dấu ấn lòng bàn tay vàng đồng mờ đậm dần lướt ngắn, chạm địch dội gợn sóng vuông bo góc gây sát thương cận chiến chắc và đẩy nhẹ.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'kc_s2_bell_wave_daze', n: 'Phật Quang Chiếu Khốc', tagLabel: 'Chuông Đồng · Choáng Ngắn', dmgSummary: '105% Công · Đẩy dạt + Choáng cực ngắn', shapeLabel: 'Chuông đồng trên vai + Sóng âm + Sao choáng', c: 16, cd: 8.0, d: 1.05, stunDur: 0.75, s: 1.4, knockback: 75, range: 175, aoeRadius: 175, tauntRadius: 195, novaDmg: true, desc: 'Chuông đồng nhỏ nảy trên vai gõ một nhịp phát sóng âm tròn dày kèm sao choáng lắc lư, đẩy dạt quái quanh thân và gây choáng cực ngắn.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'kc_s3_golden_bell_dome', n: 'Bất Động Kim Chung', tagLabel: 'Đại Hồng Chung · Khiên + Giáp/Kháng', dmgSummary: '0% ST · Khiên 24% HP · +30% Giáp & Kháng Phép', shapeLabel: 'Đại hồng chung bán trong suốt úp thân', c: 20, cd: 10.5, d: 0, range: 140, shieldPct: 0.24, shieldDur: 4.5, reflectPct: 0.22, fullGuard: true, supportPkg: { buffKey: 'kimcuong_bell_dome', label: 'Kim Chung (+30% Giáp/Kháng)', radius: 140, effects: { duration: 4.5, defPct: 0.30, dmgReductionPct: 0.14 } }, desc: 'Đại hồng chung bán trong suốt khắc hoa văn cổ úp từ trên cao, rung nhẹ tỏa gợn đồng khi hứng đòn tạo khiên lớn và tăng mạnh Giáp/Kháng.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'kc_s4_6ring_staff_quake', n: 'Hàng Ma Kim Cang Trượng', tagLabel: '6 Khoen Sắt · Chấn Động Quanh Thân', dmgSummary: '155% Công + 6% HP tối đa · Làm chậm + Hất nhẹ', shapeLabel: 'Giậm trượng 6 khoen + Chấn động tròn đều', c: 22, cd: 8.5, d: 1.55, maxHpDmgPct: 0.06, s: 2.2, knockback: 55, range: 180, aoeRadius: 185, desc: 'Giậm thiền trượng bật sáng 6 khoen sắt phóng chấn động đất đá tròn đều gây sát thương vùng gần, làm chậm và hất ngã nhẹ kẻ quanh thân.' },
      { mechanic: 'tether_link', vfxRecipeId: 'kc_s5_prayer_beads_transfer', n: 'Từ Bi Độ Chuyển', tagLabel: 'Tràng Hạt Vàng · Chuyển Thương / Hồi HP', dmgSummary: '0% ST · Gánh/Giảm 25% ST cho đội (Solo: Giảm ST + Hồi 12% HP)', shapeLabel: 'Chuỗi tràng hạt vàng nối bảo hộ', c: 24, cd: 12.0, d: 0, range: 380, tetherDur: 5.0, selfHealPct: 0.12, supportPkg: { buffKey: 'kimcuong_beads_ward', label: 'Từ Bi Độ Chuyển (-25% ST Nhận)', radius: 380, maxLowHpTargets: 1, healMaxHpPct: 0.10, shieldMaxHpPct: 0.14, shieldDur: 5.0, effects: { duration: 5.0, dmgReductionPct: 0.25 } }, desc: 'Nối chuỗi tràng hạt vàng lơ lửng từ đồng minh thấp máu về thân để gánh/giảm sát thương hộ; khi đi solo chuỗi hạt xoay quanh thân giúp giảm thương và hồi nhẹ HP.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'kc_s6_buddha_twin_palms', n: 'Như Lai Pháp Tướng', tagLabel: 'Tuyệt Kỹ · Tượng Phật Vỗ Song Chưởng', dmgSummary: '265% Công + 10% HP tối đa · Ép tụ + Choáng ngắn', shapeLabel: 'Tượng Phật vàng + 2 bàn tay đồng vỗ ngang', c: 46, cd: 21.0, d: 2.65, maxHpDmgPct: 0.10, pullDir: 'in', stunDur: 1.3, s: 2.2, range: 250, aoeRadius: 230, desc: 'Hiện Tượng Phật vàng bán thân uy nghi sau lưng, hai bàn tay đồng khổng lồ vỗ ngang khép chặt từ hai bên gây ST AoE mạnh, ép tụ và choáng ngắn.' },
    ],
    passives: [
      { n: 'Kim Cang Bất Hoại', desc: '+260 Sinh Lực & +24 Phòng Thủ', bonuses: { hp: 260, def: 24 } },
      { n: 'La Hán Thần Lực', desc: '+14 Công Vật Lý & +8 Phòng Thủ', bonuses: { atk: 14, def: 8 } },
    ],
  }),

  // ===== 13. TINH THẦN CÁC — [AD + Pháp Sư] =====
  buildFaction({
    id: 'tinhthan', n: 'Tinh Thần Các', element: 'Tinh Tú', roleTag: 'AD + Pháp Sư', mobaClass: 'AD + Pháp Sư', archetype: 'ad_mage',
    sprite: 'hero_linh_dao', weaponSprite: 'weapon_tinhthan',
    c: '#7986cb', d: 'Bắn tỉa tầm siêu xa kiểu Elsu, đặt 2 ngôi sao cắt tia laser, nhảy lùi thả sao nổ & mưa sao băng 5 đợt', rng: 1, basicRange: 395,
    baseStats: { baseHP: 128, baseMP: 140, baseAtk: 19, baseSkillAtk: 27, baseDef: 6, critRate: 15, critDmg: 190, moveSpeed: 150, attackSpeed: 1.02, armorPen: 0.24, lifeSteal: 0.01, dmgReduction: 0.02, attackRange: 395 },
    statGrowth: { hp: 17, mp: 19, atk: 3.8, skillAtk: 5.0, def: 0.8 },
    statRatings: { dmg: 97, surv: 39, cc: 73, mob: 48 },
    visualSignature: { motion: 'star_invoke', coreColor: '#fff59d', rimColor: '#3949ab', particleColor: '#ffd54f', particleShape: 'star', audioStyle: 'astral', glyph: '星' },
    skills: [
      { mechanic: 'chain_bounce', vfxRecipeId: 'tt_s1_4point_star_chain', n: 'Tinh Quang Lạc Điểm', tagLabel: 'Sao 4 Cánh · Nối 2 Đích', dmgSummary: '160% Công tầm xa · Bật chòm sao sang 2 mục tiêu gần', shapeLabel: 'Tia sáng sao 4 cánh nối chòm sao', c: 14, cd: 3.6, d: 1.60, chainCount: 3, range: 430, desc: 'Tia sáng mảnh lam nhạt vẽ điểm sao 4 cánh trên đầu mục tiêu rồi nối đường chòm sao bật sang 1–2 kẻ kế cận.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'tt_s2_tri_star_reveal_zone', n: 'Chòm Sao Thần Chiếu', tagLabel: 'Tam Giác Sao · Lộ Tàng Hình + Crit', dmgSummary: '85% Công · Lộ tàng hình + +12% Tỷ Lệ Crit đội', shapeLabel: '3 ngôi sao nối tam giác lệch', c: 18, cd: 8.5, d: 0.85, dotDur: 4.5, range: 410, aoeRadius: 190, supportPkg: { buffKey: 'tinhthan_tri_star_crit', label: 'Chòm Sao (+12% Tỷ Lệ Crit)', radius: 340, effects: { duration: 4.5, critRatePct: 12 } }, desc: 'Nối 3 ngôi sao tí hon dưới đất thành tam giác lệch phát viền sao, làm lộ kẻ địch tàng hình và tăng nhẹ Tỷ Lệ Chí Mạng cho bản thân & đồng minh.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'tt_s3_60deg_comet_crash', n: 'Tinh Vẫn Thiên Lạc', tagLabel: 'Sao Chổi 60° · ST Điểm Mạnh', dmgSummary: '235% Công rơi điểm · Làm chậm nhẹ', shapeLabel: 'Sao chổi xéo 60° kéo đuôi vàng-lam', c: 20, cd: 6.5, d: 2.35, s: 1.8, range: 460, aoeRadius: 145, desc: 'Vệt sao chổi xéo góc 60° kéo đuôi bụi vàng-lam dài lao từ góc trên màn hình nổ bụi tinh tú gây sát thương rơi điểm mạnh và làm chậm nhẹ.' },
      { mechanic: 'summon_or_trap', vfxRecipeId: 'tt_s4_astrolabe_slow_turret', n: 'Nguyệt Kính Chiêm Bốc', tagLabel: 'Đĩa Thiên Văn · Tự Bắn Khóa Chậm', dmgSummary: '195% Công theo nhịp · Tự bắn tia khóa chậm 7s', shapeLabel: 'Đĩa thiên văn Nguyệt Kính xoay lệch trục', c: 24, cd: 10.5, d: 1.95, s: 2.0, range: 410, aoeRadius: 210, summonType: 'astrolabe', summonName: 'Nguyệt Kính Chiêm Bốc', summonDur: 7.0, summonPower: 0.85, desc: 'Đặt Đĩa Thiên Văn Nguyệt Kính xoay lệch trục dưới đất tự động bắn tia ánh sao khóa chậm kẻ địch bước vào vùng kiểm soát.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'tt_s5_milkyway_haste_bridge', n: 'Thiên Hà Quỹ Đạo', tagLabel: 'Dải Ngân Hà · Tăng Tốc + Hồi MP', dmgSummary: '130% Công · Đồng minh tăng tốc & hồi MP, địch bị chậm', shapeLabel: 'Dải Ngân Hà uốn cong nối 2 điểm', c: 26, cd: 11.0, d: 1.30, dotDur: 4.2, s: 1.8, range: 420, aoeRadius: 185, supportPkg: { buffKey: 'tinhthan_milkyway', label: 'Thiên Hà (+22% Tốc Chạy · +MP)', radius: 360, mpBase: 20, mpMaxPct: 0.08, effects: { duration: 4.2, moveSpeedPct: 0.22 } }, desc: 'Mở dải Ngân Hà bán trong suốt uốn cong nối 2 điểm giúp bản thân/đồng minh tăng tốc chạy, hồi nhẹ MP và làm chậm kẻ địch bước qua.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'tt_s6_big_dipper_7star_drop', n: 'Vạn Tinh Quy Tụ', tagLabel: 'Tuyệt Kỹ · Chòm Bắc Đẩu 7 Sao', dmgSummary: '385% Công AoE lớn · Giảm Giáp & Kháng Phép địch', shapeLabel: '7 ngôi sao Bắc Đẩu sáng lần lượt sụp nổ', c: 48, cd: 19.5, d: 3.85, s: 2.0, range: 470, aoeRadius: 230, armorBreakDur: 4.5, enemyDebuff: { key: 'tinhthan_dipper_shred', duration: 4.5, enemyVulnerablePct: 0.15 }, desc: 'Làm tối nhẹ vùng xanh thẫm, 7 ngôi sao lớn sáng lần lượt nối thành chòm Bắc Đẩu rồi đồng loạt sụp xuống nổ mưa bụi sao gây ST AoE lớn và giảm Kháng/Giáp.' },
    ],
    passives: [
      { n: 'Tinh Tú Linh Mạch', desc: '+26 Nội Công & +65 Nội Năng', bonuses: { skillAtk: 26, mp: 65 } },
      { n: 'Thiên Tinh Chuẩn Xác', desc: '+10% Bạo Kích', bonuses: { crit: 10 } },
    ],
  }),

  // ===== 14. KHÔI LỖI MÔN — [Đỡ Đòn + Support] =====
  buildFaction({
    id: 'khoiloi', n: 'Khôi Lỗi Môn', element: 'Cơ Quan', roleTag: 'Đỡ Đòn + Support', mobaClass: 'Đỡ Đòn + Support', archetype: 'tank_support',
    sprite: 'hero_huyen_anh', weaponSprite: 'weapon_khoiloi',
    c: '#ffb74d', d: 'Chắn đạn & chia sẻ giáp đội: Thiết Giáp Khôi Lỗi tỏa hào quang +25% Giáp, dây cơ quan +30% Giáp & Khiên dày, tường thép chặn 100% đạn', rng: 1, basicRange: 300,
    baseStats: { baseHP: 214, baseMP: 138, baseAtk: 11, baseSkillAtk: 13, baseDef: 15, critRate: 6, critDmg: 150, moveSpeed: 152, attackSpeed: 0.98, armorPen: 0.08, lifeSteal: 0.02, dmgReduction: 0.14, attackRange: 300, supportFactor: 1.24 },
    statGrowth: { hp: 30, mp: 18, atk: 2.2, skillAtk: 2.6, def: 1.95 },
    statRatings: { dmg: 50, surv: 89, cc: 85, mob: 45 },
    visualSignature: { motion: 'puppet_string', coreColor: '#ffe082', rimColor: '#8d6e63', particleColor: '#ffb74d', particleShape: 'gear', audioStyle: 'mech', glyph: '機' },
    skills: [
      { mechanic: 'volley_fan', vfxRecipeId: 'kl_s1_3_gear_ricochet', n: 'Cơ Quan Phi Tiễn', tagLabel: '3 Bánh Răng · Nảy Nhanh', dmgSummary: '135% Công (3 nhịp nhanh) · Xuyên/nảy ngắn', shapeLabel: '3 bánh răng sắt quay tít tóe tia lửa', c: 14, cd: 3.8, d: 1.35, fanCount: 3, coneDeg: 32, range: 340, desc: 'Ống cơ khí phóng 3 bánh răng sắt quay tít ghim dọc đất rồi nảy tóe tia lửa xám gây 3 nhịp sát thương nhanh.' },
      { mechanic: 'wall_barrier', vfxRecipeId: 'kl_s2_wood_ox_shield_wall', n: 'Mộc Ngưu Chặn Đường', tagLabel: 'Rối Gỗ Chắn Hướng · Khiên Mỏng', dmgSummary: '85% Công · Dựng chắn đẩy nhẹ + Khiên 14% HP', shapeLabel: 'Con rối gỗ-đồng bung thành khiên chắn', c: 18, cd: 8.5, d: 0.85, range: 230, wallWidth: 195, wallDur: 3.8, knockback: 65, supportPkg: { buffKey: 'khoiloi_wood_ox', label: 'Mộc Ngưu (Khiên Cơ Quan)', radius: 280, shieldMaxHpPct: 0.14, shieldDur: 4.0, effects: { duration: 4.0, defPct: 0.18 } }, desc: 'Con rối gỗ lăn một vòng bung thành khiên bù nhìn gỗ-đồng chặn hướng đẩy nhẹ địch và tạo khiên cơ giới mỏng cho chủ.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'kl_s3_5_copper_puppet_strings', n: 'Tơ Lưới Cơ Giáp', tagLabel: '5 Dây Đồng · Trói Khớp', dmgSummary: '115% Công · Trói chân / Khống chế ngắn', shapeLabel: '5 sợi dây đồng mảnh ghim khớp vai', c: 18, cd: 7.5, d: 1.15, rootDur: 1.5, s: 1.8, range: 330, width: 58, desc: 'Năm sợi dây đồng mảnh ghim thẳng vào khớp vai địch khiến mục tiêu khựng giật cứng, gây sát thương nhẹ và trói chân ngắn.' },
      { mechanic: 'summon_or_trap', vfxRecipeId: 'kl_s4_steam_twin_turret', n: 'Pháo Đài Búa Máy', tagLabel: 'Ụ Pháo Hơi Nước · Tự Xoay Bắn', dmgSummary: '150% Công · Ụ pháo 2 nòng tự bắn 8s (tự hủy khi đổi map)', shapeLabel: 'Ụ pháo cơ khí đồng 2 nòng hơi nước lam', c: 24, cd: 10.5, d: 1.50, range: 300, aoeRadius: 260, summonType: 'turret', summonName: 'Pháo Đài Búa Máy', summonDur: 8.0, summonPower: 0.90, desc: 'Đặt ụ Pháo Đài cơ khí đồng 2 nòng tự xoay bắn đạn bi nóng kèm khói hơi nước vào mục tiêu gần nhất trong 8s.' },
      { mechanic: 'summon_or_trap', vfxRecipeId: 'kl_s5_2_crawler_gear_mines', n: 'Mìn Bánh Răng Tự Hành', tagLabel: '2 Bọ Máy Đuổi Nổ · Làm Chậm', dmgSummary: '185% Công (2 mìn tự hành) · Nổ vùng + Làm chậm', shapeLabel: '2 bọ bánh răng chân cơ khí đuổi địch', c: 26, cd: 9.5, d: 1.85, s: 2.2, range: 320, trapRadius: 72, aoeRadius: 135, trapDur: 9.0, trapCount: 2, chaseEnemy: true, desc: 'Thả 2 bọ máy bánh răng chân cơ khí tự bò đuổi kẻ địch gần nhất, chạm trúng bung lò xo và răng cưa gây sát thương vùng kèm làm chậm.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'kl_s6_mech_colossus_piston', n: 'Thần Cơ Cự Nhân', tagLabel: 'Tuyệt Kỹ · Cự Nhân 2 Cú Đập Pít-Tông', dmgSummary: '285% Công (2 nhịp AoE) · Đẩy lùi + Khiên cơ giáp 18% HP', shapeLabel: 'Thần Cơ Cự Nhân gỗ-đồng lõi lam đập pít-tông', c: 46, cd: 20.0, d: 2.85, knockback: 90, s: 2.0, range: 310, aoeRadius: 215, supportPkg: { buffKey: 'khoiloi_colossus_aegis', label: 'Thần Cơ (Khiên 18% HP · +20% Giáp)', radius: 340, shieldMaxHpPct: 0.18, shieldDur: 4.5, effects: { duration: 4.5, defPct: 0.20 } }, desc: 'Mảnh giáp gỗ-đồng-lõi lam bay xoắn ghép thành Thần Cơ Cự Nhân tung 2 cú đập pít-tông tỏa hơi nước rồi rã mảnh, gây ST AoE lớn, đẩy lùi và phủ khiên cơ giáp.' },
    ],
    passives: [
      { n: 'Cơ Quan Tinh Xảo', desc: '+18 Phòng Thủ & +60 Nội Năng', bonuses: { def: 18, mp: 60 } },
      { n: 'Bánh Răng Linh Động', desc: '+16 Tốc Độ & +190 Sinh Lực', bonuses: { spd: 16, hp: 190 } },
    ],
  }),

  // ===== 15. NGỰ THÚ TÔNG — [AD + Đấu Sĩ] =====
  buildFaction({
    id: 'nguthu', n: 'Ngự Thú Tông', element: 'Thú Hồn', roleTag: 'AD + Đấu Sĩ', mobaClass: 'AD + Đấu Sĩ', archetype: 'ad_fighter',
    sprite: 'hero_phuong_vu', weaponSprite: 'weapon_nguthu',
    c: '#ffab40', d: 'Song chiến cùng Chiến Lang săn mồi, bắn tên hợp kích, Linh Ưng bổ thẳng, bẫy lưới & đàn linh thú xung phong', rng: 1, basicRange: 295,
    baseStats: { baseHP: 186, baseMP: 108, baseAtk: 22, baseSkillAtk: 18, baseDef: 11, critRate: 12, critDmg: 174, moveSpeed: 174, attackSpeed: 1.14, armorPen: 0.18, lifeSteal: 0.06, dmgReduction: 0.08, attackRange: 295 },
    statGrowth: { hp: 26, mp: 13, atk: 4.2, skillAtk: 3.6, def: 1.4 },
    statRatings: { dmg: 86, surv: 79, cc: 71, mob: 78 },
    visualSignature: { motion: 'beast_roar', coreColor: '#ffe082', rimColor: '#e65100', particleColor: '#ffab40', particleShape: 'beast_fang', audioStyle: 'beast', glyph: '獸' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'nt_s1_tiger_phantom_lunge', n: 'Mãnh Hổ Phác Ảnh', tagLabel: 'Mãnh Hổ Chồm Xé · Phá Giáp', dmgSummary: '170% Công cận chiến · Xé giáp nhẹ 3.5s', shapeLabel: 'Bóng Mãnh Hổ hổ phách chồm từ vai', c: 14, cd: 3.6, d: 1.70, range: 185, aoeRadius: 175, coneDeg: 105, armorBreakDur: 3.5, desc: 'Nén khói vàng phóng bóng Mãnh Hổ hổ phách chồm ngắn từ vai cắn xé rồi tan thành cát vàng, gây sát thương cận chiến mạnh và xé giáp nhẹ.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'nt_s2_hawk_circle_dive', n: 'Ưng Nhãn Truy Tung', tagLabel: 'Bóng Ưng Bổ Nhịp · Lộ Mục Tiêu', dmgSummary: '175% Công theo nhịp · Đánh dấu lộ mục tiêu + +12% ST', shapeLabel: 'Bóng chim ưng lượn vòng bổ xéo', c: 16, cd: 6.5, d: 1.75, range: 410, aoeRadius: 150, enemyDebuff: { key: 'nguthu_hawk_mark', duration: 4.5, enemyVulnerablePct: 0.12 }, desc: 'Thả bóng chim ưng sải cánh bay vòng trên đầu mục tiêu rồi lao xéo xuống mổ tia gió, gây sát thương bám đuổi và đánh dấu lộ mục tiêu.' },
      { mechanic: 'cone_slash', vfxRecipeId: 'nt_s3_wolf_howl_v_wave', n: 'Vạn Thú Gầm Thét', tagLabel: 'Sóng Gầm Chữ V · Buff SM & Tốc Đánh', dmgSummary: '140% Công · Hất dạt địch + +20% SM & +22% Tốc Đánh', shapeLabel: 'Sóng âm chữ V kèm bóng mặt sói', c: 20, cd: 8.5, d: 1.40, knockback: 80, range: 220, aoeRadius: 210, coneDeg: 110, supportPkg: { buffKey: 'nguthu_beast_howl', label: 'Vạn Thú Gầm (+20% SM · +22% Tốc Đánh)', radius: 240, effects: { duration: 4.5, atkPct: 0.20, atkSpeedPct: 0.22 } }, desc: 'Phát sóng âm chữ V theo hướng hô kèm bóng mặt sói mờ hất dạt địch gần và cường hóa Sức Mạnh cùng tốc đánh ngắn hạn.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'nt_s4_twin_spirit_wolves_orbit', n: 'Linh Lang Hộ Chủ', tagLabel: '2 Linh Lang Chạy Vòng · Hút HP', dmgSummary: '195% Công cắn lướt · Hộ thân + Hút 25% HP khi cắn', shapeLabel: '2 bóng Linh Lang chạy vòng ngược chiều', c: 24, cd: 9.5, d: 1.95, range: 160, aoeRadius: 160, shieldPct: 0.12, shieldDur: 4.5, orbitCount: 2, orbitVfxRecipeId: 'nt_s4_twin_spirit_wolves_orbit', lifesteal: 0.25, desc: 'Hai bóng Linh Lang thảo nguyên chạy vòng ngược chiều sát chân tự lao ra cắn lướt kẻ áp sát và hồi nhẹ HP khi cắn trúng.' },
      { mechanic: 'blink_backstab', vfxRecipeId: 'nt_s5_rhino_charge_plow', n: 'Tê Ngưu Xung Phong', tagLabel: 'Lướt Càn Húc Tung · Tăng Giáp', dmgSummary: '190% Công · Lướt càn + Hất văng + +22% Giáp ngắn', shapeLabel: 'Bóng đầu tê giác đồng đẩy lướt cuộn bụi', c: 26, cd: 9.0, d: 1.90, knockback: 85, s: 1.4, range: 265, dashDist: 260, supportPkg: { buffKey: 'nguthu_rhino_armor', label: 'Tê Ngưu (+22% Giáp)', radius: 140, effects: { duration: 3.5, defPct: 0.22 } }, desc: 'Bóng đầu tê giác đồng đẩy người tung lao thẳng húc tung kẻ trên đường kèm bụi cuộn hai bên, hất văng nhẹ và tăng Giáp ngắn.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'nt_s6_3wave_beast_stampede', n: 'Vạn Thú Triều Tông', tagLabel: 'Tuyệt Kỹ · 3 Làn Sóng Bầy Thú', dmgSummary: '370% Công (3 làn AoE rộng) · Đẩy ngã nhẹ', shapeLabel: 'Đàn Mãnh Hổ & Linh Lang chạy 3 làn sóng', c: 48, cd: 20.0, d: 3.70, knockback: 95, s: 2.0, range: 470, width: 175, desc: 'Triệu đàn bóng thú Mãnh Hổ, Linh Lang chạy nối 3 làn sóng ngang sân mang cát bụi thảo nguyên gây 3 đợt sát thương AoE rộng và đẩy ngã nhẹ.' },
    ],
    passives: [
      { n: 'Man Thú Chi Lực', desc: '+20 Công Vật Lý & +170 Sinh Lực', bonuses: { atk: 20, hp: 170 } },
      { n: 'Linh Thú Đồng Hành', desc: '+20 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 20, crit: 6 } },
    ],
  }),

  // ===== 16. ÂM LUẬT CUNG — [Support + AD] =====
  buildFaction({
    id: 'amluat', n: 'Âm Luật Cung', element: 'Âm Ba', roleTag: 'Support + AD', mobaClass: 'Support + AD', archetype: 'support_ad',
    sprite: 'hero_phuong_vu', weaponSprite: 'weapon_amluat',
    c: '#ff80ab', d: 'Nhịp Điệu Tăng Tốc & Hào Quang: tăng +35% Tốc Đánh toàn đội, giải khống -2s hồi chiêu, +20% Xuyên Giáp & đại sóng tiên nhạc hồi máu', rng: 1, basicRange: 365,
    baseStats: { baseHP: 168, baseMP: 154, baseAtk: 11, baseSkillAtk: 13, baseDef: 9, critRate: 8, critDmg: 152, moveSpeed: 168, attackSpeed: 1.08, armorPen: 0.08, lifeSteal: 0.03, dmgReduction: 0.07, attackRange: 365, supportFactor: 1.28 },
    statGrowth: { hp: 23, mp: 20, atk: 2.2, skillAtk: 2.5, def: 1.2 },
    statRatings: { dmg: 54, surv: 81, cc: 87, mob: 62 },
    visualSignature: { motion: 'zither_strum', coreColor: '#ffe082', rimColor: '#f06292', particleColor: '#ff80ab', particleShape: 'note', audioStyle: 'music', glyph: '音' },
    skills: [
      { mechanic: 'line_pierce', vfxRecipeId: 'al_s1_sine_string_snap', n: 'Cổ Cầm Đoạn Huyền', tagLabel: 'Dây Đàn Sóng Sin · Chuẩn Xác', dmgSummary: '130% Công tầm xa chuẩn xác', shapeLabel: 'Dây đàn rung sóng sin bật tia nhạc', c: 14, cd: 3.4, d: 1.30, range: 410, width: 52, desc: 'Gảy phóng một dây đàn căng ngang rung sóng sin biên độ cao rồi đứt bật tia nhạc sắc gây sát thương tầm xa chuẩn xác.' },
      { mechanic: 'tether_link', vfxRecipeId: 'al_s2_5note_wave_heal', n: 'Thanh Âm Tịnh Khúc', tagLabel: '5 Nốt Nhạc · Hồi HP + Hồi MP', dmgSummary: '0% ST · Hồi HP êm + Tăng tốc hồi MP cho đội', shapeLabel: '5 nốt nhạc cổ dập dềnh sóng nhạc', c: 18, cd: 7.5, d: 0, range: 400, tetherDur: 4.5, supportPkg: { buffKey: 'amluat_tinh_khuc', label: 'Thanh Âm (+HP · +Hồi MP)', radius: 400, healMult: 1.30, mpBase: 24, mpMaxPct: 0.08, effects: { duration: 4.5, healRecvPct: 0.14 } }, desc: 'Thả chuỗi 5 nốt nhạc cổ bay dập dềnh sóng nhạc đậu lên đồng minh hoặc bản thân nở vòng sáng hồng dịu, hồi HP êm và tăng nhẹ tốc hồi MP.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'al_s3_twin_horn_silence', n: 'Tứ Diện Sở Ca', tagLabel: '2 Quạt Sóng Kèn · Câm Lặng', dmgSummary: '125% Công · Câm Lặng / Khựng kỹ năng ngắn', shapeLabel: '2 quạt sóng âm miệng kèn ép đối diện', c: 20, cd: 8.5, d: 1.25, silenceDur: 1.4, stunDur: 0.55, s: 1.4, range: 370, aoeRadius: 155, desc: 'Hai quạt sóng âm hình miệng kèn loe ép đối diện vào đầu địch kèm nốt vỡ vụn gây sát thương vừa và Câm Lặng ngắn.' },
      { mechanic: 'chain_bounce', vfxRecipeId: 'al_s4_infinity_ribbon_disrupt', n: 'Lệ Khúc Mê Tâm', tagLabel: 'Dải Vô Cực (∞) · Giảm ST Địch', dmgSummary: '135% Công (2 mục tiêu) · Giảm 20% tốc đánh & ST địch', shapeLabel: 'Dải lụa thanh âm uốn hình vô cực ∞', c: 22, cd: 8.5, d: 1.35, chainCount: 2, s: 1.8, range: 390, enemyDebuff: { key: 'amluat_infinity_weaken', duration: 4.2, enemyWeakenPct: 0.20 }, desc: 'Dải lụa thanh âm mảnh uốn hình vô cực (∞) xoay nằm ngang qua 2 mục tiêu gây sát thương và giảm nhẹ tốc đánh/sát thương địch.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'al_s5_5staff_bounce_ring', n: 'Ngũ Âm Luyện Ngục', tagLabel: '5 Khuông Nhạc · ST Nhịp + Chậm', dmgSummary: '175% Công vùng theo nhịp · Làm chậm địch', shapeLabel: '5 khuông dây đàn tròn + Nốt nhảy nhịp', c: 26, cd: 10.5, d: 1.75, dotDur: 4.0, s: 2.2, range: 380, aoeRadius: 190, desc: 'Dưới đất sáng 5 khuông dây đàn uốn tròn, từng nốt nhạc nhảy bập bênh giật nhịp kẻ địch đứng trong gây sát thương theo nhịp và làm chậm.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'al_s6_guqin_web_pluck_burst', n: 'Thập Diện Mai Phục', tagLabel: 'Tuyệt Kỹ · Cổ Cầm Mạng Dây + Hồi HP', dmgSummary: '235% Công AoE · Đẩy bật nhẹ + Hồi HP đồng minh', shapeLabel: 'Cổ cầm ngọc giữa sân + Mạng dây sáng rung giật', c: 46, cd: 20.0, d: 2.35, knockback: 85, s: 1.8, range: 390, aoeRadius: 230, supportPkg: { buffKey: 'amluat_guqin_ult', label: 'Thập Diện (Hồi HP · +20% Tốc Đánh)', radius: 420, healMult: 1.65, effects: { duration: 5.0, atkSpeedPct: 0.20 } }, desc: 'Cổ cầm ngọc trắng-vàng-hồng hiện giữa sân phóng mạng dây sáng căng chéo rồi đồng loạt rung giật hất bật toàn vùng và hồi nhẹ HP cho đồng minh.' },
    ],
    passives: [
      { n: 'Ngũ Âm Cộng Hưởng', desc: '+90 Nội Năng & +140 Sinh Lực', bonuses: { mp: 90, hp: 140 } },
      { n: 'Cầm Tâm Tự Tại', desc: '+20 Tốc Độ & +10 Phòng Thủ', bonuses: { spd: 20, def: 10 } },
    ],
  }),

  // ===== 17. U MINH QUỶ CỐC — [Pháp Sư + Đỡ Đòn] =====
  buildFaction({
    id: 'quycoc', n: 'U Minh Quỷ Cốc', element: 'Quỷ Đạo', roleTag: 'Pháp Sư + Đỡ Đòn', mobaClass: 'Pháp Sư + Đỡ Đòn', archetype: 'mage_tank',
    sprite: 'hero_huyen_anh', weaponSprite: 'weapon_quycoc',
    c: '#1de9b6', d: 'Móc kéo linh hồn, vòng 3 oan hồn xoay hút máu, âm phong Hoảng Sợ, dây hút hồn, hóa sương miễn ST & Quỷ Môn câm lặng', rng: 1, basicRange: 315,
    baseStats: { baseHP: 202, baseMP: 126, baseAtk: 13, baseSkillAtk: 22, baseDef: 13, critRate: 9, critDmg: 164, moveSpeed: 156, attackSpeed: 1.00, armorPen: 0.14, lifeSteal: 0.10, dmgReduction: 0.12, attackRange: 315 },
    statGrowth: { hp: 28, mp: 17, atk: 2.8, skillAtk: 4.3, def: 1.65 },
    statRatings: { dmg: 80, surv: 89, cc: 89, mob: 50 },
    visualSignature: { motion: 'chain_whip', coreColor: '#a7ffeb', rimColor: '#00695c', particleColor: '#1de9b6', particleShape: 'ghost_flame', audioStyle: 'ghost', glyph: '鬼' },
    skills: [
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'qc_s1_bone_hand_ankle_grab', n: 'U Hồn Quỷ Trảo', tagLabel: 'Bàn Tay Xương · Bấu Cổ Chân', dmgSummary: '150% Công nhanh · Làm chậm ngắn', shapeLabel: 'Bàn tay xương trắng xanh xộc lên từ bóng', c: 14, cd: 3.6, d: 1.50, s: 1.8, range: 350, aoeRadius: 115, desc: 'Bàn tay xương trắng xanh xộc lên từ bóng dưới chân địch bấu chặt cổ chân rồi tan tro lạnh, gây sát thương nhanh và làm chậm ngắn.' },
      { mechanic: 'volley_fan', vfxRecipeId: 'qc_s2_3_wisp_curve_dart', n: 'Quỷ Hỏa Lập Lòe', tagLabel: '3 Ma Trơi Vòng Cung · Giảm Kháng/Giáp', dmgSummary: '195% Công (3 ma trơi đuổi cung) · Nguyền giảm Giáp/Kháng', shapeLabel: '3 đốm ma trơi lục-xanh đâm xiên đường cung', c: 18, cd: 6.5, d: 1.95, fanCount: 3, coneDeg: 42, range: 380, armorBreakDur: 4.0, stackTag: 'curse', stackApply: 1, enemyDebuff: { key: 'quycoc_wisp_curse', duration: 4.0, enemyVulnerablePct: 0.12 }, desc: 'Ba đốm ma trơi lục-xanh đuôi cong mềm nhảy lò cò quanh thân rồi bất ngờ bứt tốc đâm xiên đường cung lệch, nguyền giảm nhẹ Kháng/Giáp.' },
      { mechanic: 'tether_link', vfxRecipeId: 'qc_s3_soul_extract_drain', n: 'Âm Phủ Chuyển Hồn', tagLabel: 'Rút Bóng Hồn · Hút HP & MP', dmgSummary: '195% Công liên kết · Hút 45% HP + Hồi MP trực tiếp', shapeLabel: 'Sợi khói ma rút bóng hồn trắng mờ về thân', c: 20, cd: 8.5, d: 1.95, range: 340, tetherEnemy: true, tetherDur: 3.2, lifesteal: 0.45, mpRefundPerHit: 10, desc: 'Sợi khói ma nối vào địch rút một bóng hồn trắng mờ kéo ngược về người tung, gây sát thương liên kết và hút HP lẫn MP trực tiếp.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'qc_s4_burnt_talisman_blind', n: 'Dạ Khóc Tà Bùa', tagLabel: 'Sớ Vàng Cháy Đen · Nguyền Giảm ST', dmgSummary: '185% Công · Nguyền giảm 24% ST & Chính Xác địch', shapeLabel: 'Lá sớ cháy đen bay xoáy dán rung bốc khói', c: 22, cd: 8.5, d: 1.85, s: 1.8, range: 360, aoeRadius: 145, stackTag: 'curse', stackApply: 1, enemyDebuff: { key: 'quycoc_talisman_blind', duration: 4.2, enemyWeakenPct: 0.24 }, desc: 'Ném lá sớ giấy vàng cháy đen bay xoáy lộn dán rung lên đích bốc khói âm binh, nguyền rủa làm giảm Chính Xác và sát thương địch.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'qc_s5_ghost_parade_fissure', n: 'Bách Quỷ Dạ Hành', tagLabel: '6 Bóng Áo Choàng · Xuyên Tuyến', dmgSummary: '245% Công xuyên tuyến · Tích cộng dồn Nguyền Rủa', shapeLabel: 'Khe nứt xám lạnh + 6 bóng áo choàng trượt xuyên', c: 26, cd: 9.5, d: 2.45, s: 1.8, range: 430, width: 92, stackTag: 'curse', stackApply: 2, desc: 'Khe nứt xám lạnh mở trên đất thả 5–6 bóng áo choàng không mặt trượt ngoằn ngoèo xuyên đội hình, gây sát thương xuyên tuyến và tích nguyền rủa.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'qc_s6_underworld_gate_chains', n: 'Diêm Vương Triệu Lệnh', tagLabel: 'Tuyệt Kỹ · Cửa Đá Âm Phủ + Xích Đen', dmgSummary: '355% Công AoE · Đẩy lùi/Hoảng loạn + Hồi HP & MP theo mục tiêu', shapeLabel: 'Cửa đá Âm Phủ nứt hé phun sương xanh + Xích đen', c: 48, cd: 20.0, d: 3.55, knockback: 95, s: 2.2, range: 370, aoeRadius: 220, missingHpHealPerHit: 0.08, mpRefundPerHit: 16, stackTag: 'curse', stackDetonate: true, desc: 'Cửa đá Âm Phủ nứt hé phun sương xanh lạnh cùng dây xích đen lùa mục tiêu giật lùi gây ST AoE cao, đẩy lùi và kích nổ hồi HP/MP theo số mục tiêu trúng.' },
    ],
    passives: [
      { n: 'Âm Hồn Bất Diệt', desc: '+20 Nội Công & +180 Sinh Lực', bonuses: { skillAtk: 20, hp: 180 } },
      { n: 'U Minh Quỷ Bộ', desc: '+14 Phòng Thủ & +6% Bạo Kích', bonuses: { def: 14, crit: 6 } },
    ],
  }),

  // ===== 18. LONG TỘC HUYẾT MẠCH — [Đấu Sĩ Thuần] (#20 trong 23 phái!) =====
  buildFaction({
    id: 'longtoc', n: 'Long Tộc Huyết Mạch', element: 'Long Uy', roleTag: 'Đấu Sĩ Thuần', mobaClass: 'Đấu Sĩ Thuần', archetype: 'pure_fighter',
    sprite: 'hero_xich_diem', weaponSprite: 'weapon_longtoc',
    c: '#ff9100', d: 'Đấu sĩ Chân Long thuần túy: quét quạt 3 nhịp, lướt chém hất tung, cường hóa hồi máu, long lân đỡ đòn, boomerang & hóa cuồng', rng: 0, basicRange: 155, basicAimType: 'cone',
    baseStats: { baseHP: 214, baseMP: 94, baseAtk: 24, baseSkillAtk: 18, baseDef: 13, critRate: 12, critDmg: 178, moveSpeed: 164, attackSpeed: 1.06, armorPen: 0.22, lifeSteal: 0.08, dmgReduction: 0.11, attackRange: 155 },
    statGrowth: { hp: 30, mp: 11, atk: 4.5, skillAtk: 3.6, def: 1.75 },
    statRatings: { dmg: 90, surv: 85, cc: 74, mob: 70 },
    visualSignature: { motion: 'dragon_claw', coreColor: '#fff176', rimColor: '#dd2c00', particleColor: '#ff9100', particleShape: 'dragon_scale', audioStyle: 'dragon', glyph: '龍' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'lt_s1_4claw_gold_scales', n: 'Long Trảo Toái Không', tagLabel: '4 vết cào vàng · Xé giáp', dmgSummary: '195% Công · Xé giáp cận chiến 3.5s', shapeLabel: '4 vết cào tỏa vảy rồng', c: 14, cd: 3.4, d: 1.95, multiHit: 2, range: 185, aoeRadius: 185, coneDeg: 130, armorBreakDur: 3.5, desc: 'Vồ chéo để lại 4 vết cào vàng rực tỏa vảy rồng lấp lánh, gây sát thương cận chiến mạnh và xé giáp mục tiêu.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'lt_s2_hex_dragon_scale_armor', n: 'Long Lân Hộ Thể', tagLabel: 'Vảy lục giác · Khiên + Kháng CC', dmgSummary: 'Khiên 22% HP · +25% Giáp/Kháng & Kháng Khống Chế', shapeLabel: 'Vảy rồng lục giác hộ thân', c: 18, cd: 9.0, d: 1.1, range: 160, shieldPct: 0.22, shieldDur: 4.5, reflectPct: 0.25, fullGuard: true, supportPkg: { buffKey: 'longtoc_scales', label: 'Long Lân (+Giáp · Kháng CC)', radius: 180, effects: { duration: 4.5, defPct: 0.25, dmgReductionPct: 0.14 } }, desc: 'Kết vảy rồng lục giác vàng xếp khít từ vai lên ngực tạo khiên, tăng Giáp/Kháng và nâng mạnh Kháng Khống Chế ngắn hạn.' },
      { mechanic: 'cone_slash', vfxRecipeId: 'lt_s3_220deg_tail_sweep', n: 'Thần Long Đuôi Quét', tagLabel: 'Quét đuôi 220° · Hất văng', dmgSummary: '185% Công · Quét 220° hất văng địch', shapeLabel: 'Bóng đuôi rồng quét 220°', c: 18, cd: 6.0, d: 1.85, range: 195, aoeRadius: 195, coneDeg: 220, knockback: 95, s: 1.2, desc: 'Xoay tròn gọi bóng đuôi rồng dài đầy vảy quét sát mặt đất góc 220° kèm bụi xoáy hất văng mọi kẻ địch.' },
      { mechanic: 'cone_slash', vfxRecipeId: 'lt_s4_cone_dragon_breath', n: 'Long Tức Phun Trào', tagLabel: 'Hơi lửa-điện · Đẩy nhẹ', dmgSummary: '215% Công · Thiêu đốt nhiều nhịp + Đẩy lùi', shapeLabel: 'Hình chóp hơi rồng rực', c: 22, cd: 7.5, d: 2.15, multiHit: 3, range: 265, aoeRadius: 265, coneDeg: 65, knockback: 45, s: 1.2, desc: 'Phun luồng hơi lửa-điện xanh vàng hình chóp rực lõi trắng thiêu đốt nhiều nhịp và đẩy lùi nhẹ kẻ địch.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'lt_s5_subsurface_dragon_breach', n: 'Tiềm Long Xuất Hải', tagLabel: 'Rồng trồi dưới đất · Hất tung', dmgSummary: '235% Công · Hất tung ngắn 1.2s', shapeLabel: 'Sóng nứt đất · Đầu rồng trồi', c: 24, cd: 9.5, d: 2.35, range: 310, aoeRadius: 175, stunDur: 1.2, knockback: 40, desc: 'Mặt đất gợn sóng nước và nứt đá lao về trước, đầu Chân Long chồm thẳng từ dưới lên hất tung mục tiêu.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'lt_s6_oriental_dragon_spiral_dive', n: 'Chân Long Giáng Thế', tagLabel: 'Tuyệt Kỹ · Rồng Xoắn Xuyên Tuyến', dmgSummary: '360% Công xuyên tuyến · Miễn khống + Tốc đánh', shapeLabel: 'Chân Long uốn 3 khúc lao xuyên', c: 50, cd: 20.0, d: 3.6, range: 430, width: 110, cleanse: true, armorBreakDur: 4.0, supportPkg: { buffKey: 'longtoc_ult', label: 'Chân Long (+30% Tốc Đánh)', radius: 220, cleanse: true, effects: { duration: 5.0, atkSpeedPct: 0.30, moveSpeedPct: 0.16 } }, desc: 'Chân Long uốn 3 khúc bay xoắn ốc từ chân lên rồi lao xuyên chiến trường kéo mưa vảy vàng, giải khống và tăng tốc đánh.' },
    ],
    passives: [
      { n: 'Chân Long Huyết Mạch', desc: '+23 Công Vật Lý & +200 Sinh Lực', bonuses: { atk: 23, hp: 200 } },
      { n: 'Long Lân Cương Giáp', desc: '+16 Phòng Thủ', bonuses: { def: 16 } },
    ],
  }),

  // ===== 19. THIÊN CƠ CÁC — [Sát Thủ + Support] (#22 trong 23 phái!) =====
  buildFaction({
    id: 'thienco', n: 'Thiên Cơ Các', element: 'Trận Pháp', roleTag: 'Sát Thủ + Support', mobaClass: 'Sát Thủ + Support', archetype: 'assassin_support',
    sprite: 'hero_co_phong', weaponSprite: 'weapon_thienco',
    c: '#4dd0e1', d: 'Tàng Hình Cứu Nguy & Soi Điểm Yếu: che tàng hình đồng đội 3s, đặt Bẫy Thiên Cơ đánh dấu địch chịu thêm +25% ST từ cả đội & dây kỳ môn cứu nguy', rng: 1, basicRange: 335,
    baseStats: { baseHP: 162, baseMP: 146, baseAtk: 13, baseSkillAtk: 14, baseDef: 9, critRate: 11, critDmg: 162, moveSpeed: 180, attackSpeed: 1.10, armorPen: 0.14, lifeSteal: 0.03, dmgReduction: 0.06, attackRange: 335, supportFactor: 1.20 },
    statGrowth: { hp: 22, mp: 19, atk: 2.4, skillAtk: 2.7, def: 1.2 },
    statRatings: { dmg: 60, surv: 66, cc: 86, mob: 88 },
    visualSignature: { motion: 'array_seal', coreColor: '#e0f7fa', rimColor: '#00838f', particleColor: '#ffd54f', particleShape: 'bagua_rune', audioStyle: 'array', glyph: '陣' },
    skills: [
      { mechanic: 'boomerang', vfxRecipeId: 'tcc_s1_compass_needle_rebound', n: 'La Bàn Xuyên Tâm', tagLabel: 'Kim la bàn 2 chiều', dmgSummary: '105% Công · Xuyên đi & nảy về tay', shapeLabel: 'Đĩa la bàn · Tia hai chiều', c: 14, cd: 4.8, d: 1.05, range: 380, skipVisual: true, armorBreakDur: 3.0, desc: 'Mở đĩa la bàn Thiên Cơ phóng kim chỉ nam đỏ xuyên thẳng mục tiêu rồi nảy bật quay về tay gây sát thương 2 chiều.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'tcc_s2_3flag_tactical_prism', n: 'Trận Cờ Chuyển Thế', tagLabel: '3 Cờ Tam Giác · Buff Tốc/CDR', dmgSummary: '0% ST · +24% Tốc chạy & -12% Hồi chiêu đội', shapeLabel: 'Tam giác 3 cờ căng màng sáng', c: 18, cd: 9.0, d: 0, range: 340, aoeRadius: 195, dotDur: 5.5, supportPkg: { buffKey: 'thienco_flags', label: 'Trận Cờ (+24% Tốc · -12% CDR)', radius: 340, effects: { duration: 5.5, moveSpeedPct: 0.24, cdrPct: 0.12 } }, desc: 'Phóng 3 lá cờ nhỏ cắm nghiêng tam giác căng màng sáng mỏng tăng tốc chạy và giảm hồi chiêu cho đồng minh.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'tcc_s3_aperture_shutter_seal', n: 'Thiên Cơ Phá Giải', tagLabel: 'Màn trập · Phá Giáp/Khiên', dmgSummary: '90% Công · Phá giáp & suy yếu phòng thủ 4s', shapeLabel: 'Vòng đồng màn trập khép gọn', c: 18, cd: 6.5, d: 0.90, range: 370, aoeRadius: 125, armorBreakDur: 4.0, s: 1.4, desc: 'Vòng đồng cơ khí xoay mở kiểu màn trập chụp lên mục tiêu rồi khép gọn, phá yếu khiên và giảm phòng thủ địch.' },
      { mechanic: 'summon_or_trap', vfxRecipeId: 'tcc_s4_2bounce_brass_mine', n: 'Địa Chấn Lôi Đạn', tagLabel: 'Cầu đồng 2 nhịp · Điểm Yếu +25%', dmgSummary: '95% Công · Nổ 6 tia · Địch chịu +25% ST cả đội', shapeLabel: 'Cầu đồng nảy 2 nhịp bung 6 tia', c: 20, cd: 7.5, d: 0.95, s: 2.0, range: 380, trapRadius: 95, aoeRadius: 145, trapDur: 16, armorBreakDur: 4.5, enemyDebuff: { key: 'thienco_vuln', duration: 5.0, enemyVulnerablePct: 0.25 }, desc: 'Quả cầu đồng nảy 2 nhịp trên cỏ rồi bung nứt 6 mảng năng lượng lục-đồng làm chậm và đánh dấu địch chịu +25% ST cả đội.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'tcc_s5_twin_stake_wire_clamp', n: 'Chân Không Cắt Dây', tagLabel: '2 Cọc Dây Ngọc · Gom Tâm', dmgSummary: '95% Công · Gom nhẹ vào tâm & cắt ngang', shapeLabel: '2 cọc nối dây ngọc kẹp cắt', c: 22, cd: 8.5, d: 0.95, range: 360, aoeRadius: 160, pullDir: 'in', s: 1.6, desc: 'Ném 2 cọc phát sáng nối dây ngọc căng ngang rồi thu hẹp kẹp cắt ngang gom mục tiêu vào tâm.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'tcc_s6_chessboard_chariot_cannon', n: 'Vạn Pháp Thiên Cơ Bàn', tagLabel: 'Tuyệt Kỹ · Bàn Cờ Xe Pháo + Crit', dmgSummary: '165% Công 3 đợt · +14% Chí Mạng đội', shapeLabel: 'Bàn cờ Thiên Cơ · 3 quân trượt lưới', c: 46, cd: 19.5, d: 1.65, range: 390, aoeRadius: 235, dotDur: 5.0, cleanse: true, enemyDebuff: { key: 'thienco_ult_vuln', duration: 5.0, enemyVulnerablePct: 0.25 }, supportPkg: { buffKey: 'thienco_ult', label: 'Thiên Cơ Bàn (+14% Chí Mạng · Giải Khống)', radius: 380, cleanse: true, effects: { duration: 5.0, critRatePct: 14 } }, desc: 'Trải Bàn Cờ Thiên Cơ lớn trên mặt đất; 3 quân Xe/Pháo ánh sáng trượt ngang dọc đúng lưới ô công kích đồng thời tăng Chí Mạng cho cả đội.' },
    ],
    passives: [
      { n: 'Thiên Cơ Thần Toán', desc: '+75 Nội Năng & +120 Sinh Lực', bonuses: { mp: 75, hp: 120 } },
      { n: 'Độn Giáp Hộ Thân', desc: '+24 Tốc Độ & +10 Phòng Thủ', bonuses: { spd: 24, def: 10 } },
    ],
  }),

  // ===== 20. CỔ THƯ VIỆN (NHO TU) — [Pháp Sư + Support] =====
  buildFaction({
    id: 'cothuvien', n: 'Cổ Thư Viện (Nho Tu)', element: 'Văn Khí', roleTag: 'Pháp Sư + Support', mobaClass: 'Pháp Sư + Support', archetype: 'mage_support',
    sprite: 'hero_thanh_van', weaponSprite: 'weapon_cothuvien',
    c: '#ffe082', d: 'Bình Phong & Giảm Công Địch: tường thư pháp chặn đạn +15% công đội, văn tự giảm 30% sát thương địch, Hạo Nhiên hồi 25% MP & khiên dày', rng: 1, basicRange: 355,
    baseStats: { baseHP: 170, baseMP: 156, baseAtk: 9, baseSkillAtk: 15, baseDef: 10, critRate: 8, critDmg: 156, moveSpeed: 156, attackSpeed: 0.98, armorPen: 0.10, lifeSteal: 0.02, dmgReduction: 0.09, attackRange: 355, supportFactor: 1.25 },
    statGrowth: { hp: 23, mp: 21, atk: 1.9, skillAtk: 2.8, def: 1.35 },
    statRatings: { dmg: 58, surv: 77, cc: 92, mob: 47 },
    visualSignature: { motion: 'brush_stroke', coreColor: '#fffde7', rimColor: '#f57f17', particleColor: '#ffe082', particleShape: 'calligraphy', audioStyle: 'brush', glyph: '道' },
    skills: [
      { mechanic: 'line_pierce', vfxRecipeId: 'ctv_s1_brush_stroke_ink_dot', n: 'Bút Phủ Điểm Nhấn', tagLabel: 'Phết mực · Giảm Kháng/Giáp', dmgSummary: '100% Công · Đánh dấu giảm phòng thủ 3.5s', shapeLabel: 'Nét bút mực ngang kết dấu chấm', c: 14, cd: 4.5, d: 1.0, range: 350, width: 58, armorBreakDur: 3.5, desc: 'Vung bút lông vạch nét phết mực ngang gọn kết thúc bằng dấu chấm mực đậm, đánh dấu giảm nhẹ giáp và kháng phép địch.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'ctv_s2_bamboo_scroll_pages_block', n: 'Thư Quyển Che Thân', tagLabel: 'Cuộn Sách Khiên · Hồi MP', dmgSummary: '0% ST · Khiên giấy cổ + Hồi 14% MP', shapeLabel: 'Cuộn sách cong lật trang đỡ đòn', c: 18, cd: 9.0, d: 0, range: 320, shieldPct: 0.20, shieldDur: 4.5, reflectPct: 0.15, supportPkg: { buffKey: 'cothu_scroll_shield', label: 'Thư Quyển (Khiên · +14% MP)', radius: 340, shieldMult: 1.5, shieldDur: 4.5, mpMaxPct: 0.14, effects: { duration: 4.5, defPct: 0.15 } }, desc: 'Mở cong cuộn sách cổ trước ngực lật từng trang giấy trắng đỡ đòn, tạo khiên hộ thân và hồi nhẹ Nội Lực.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'ctv_s3_vermilion_square_seal', n: 'Chu Sa Phong Ấn', tagLabel: 'Con Dấu Đỏ · Câm Lặng', dmgSummary: '100% Công · Đóng ấn Câm Lặng 1.6s', shapeLabel: 'Con dấu vuông đỏ chu sa giáng ấn', c: 18, cd: 7.5, d: 1.0, range: 370, aoeRadius: 135, silenceDur: 1.6, s: 1.4, desc: 'Hạ con dấu vuông đỏ chu sa lớn đóng thẳng xuống mục tiêu để lại ấn ký đỏ gây Câm Lặng ngắn ngắt chiêu địch.' },
      { mechanic: 'volley_fan', vfxRecipeId: 'ctv_s4_fan_6_razor_pages', n: 'Văn Hải Phiên Trang', tagLabel: '7 Trang Giấy Sắc · Giảm 30% Công Địch', dmgSummary: '115% Công · Quạt giấy sắc · Giảm 30% ST địch', shapeLabel: 'Quạt 7 tờ giấy trắng bay xoay', c: 20, cd: 6.5, d: 1.15, s: 1.8, fanCount: 7, coneDeg: 65, range: 380, enemyDebuff: { key: 'cothu_weaken', duration: 4.5, enemyWeakenPct: 0.30 }, desc: 'Quạt 7 tờ giấy trắng sắc xoay ngang hình cánh quạt xé mục tiêu và làm suy yếu giảm 30% sát thương kẻ địch gây ra.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'ctv_s5_calligraphy_ribbon_regen', n: 'Thư Pháp Cầm Vận', tagLabel: 'Vùng Hồi MP/s · Giảm Hồi Chiêu', dmgSummary: '0% ST · Vùng hồi MP/s & -14% Hồi chiêu đội', shapeLabel: 'Vòng gợn chữ thư pháp mềm mại', c: 22, cd: 10.5, d: 0, range: 340, aoeRadius: 190, dotDur: 5.5, cleanse: true, supportPkg: { buffKey: 'cothu_qi', label: 'Thư Pháp (Hồi MP · -14% CDR)', radius: 360, cleanse: true, mpMaxPct: 0.16, zoneMpPct: 0.05, effects: { duration: 5.5, cdrPct: 0.14 } }, desc: 'Nét bút bay thành vòng gợn chữ thư pháp dưới chân hồi liên tục Nội Lực mỗi giây và giảm hồi chiêu cho đồng minh.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'ctv_s6_4scroll_waterfall_stamp', n: 'Vạn Cổ Thư Lâm', tagLabel: 'Tuyệt Kỹ · 4 Cuộn Sách Thác Mực + Câm Lặng', dmgSummary: '175% Công AoE · Câm Lặng 2.0s + Hồi phục đội', shapeLabel: '4 cột cuộn sách đổ thác đóng ấn', c: 46, cd: 20.0, d: 1.75, range: 400, aoeRadius: 230, silenceDur: 2.0, s: 1.6, supportPkg: { buffKey: 'cothu_ult', label: 'Vạn Cổ Thư Lâm (-18% Hồi Chiêu)', radius: 400, healMult: 1.6, effects: { duration: 5.5, cdrPct: 0.18 } }, desc: 'Dựng đồng loạt 4 cột cuộn sách cổ đổ thác mực đen-đỏ rồi đóng ấn chu sa cuối gây sát thương lớn và Câm Lặng vùng trung tâm.' },
    ],
    passives: [
      { n: 'Hạo Nhiên Văn Khí', desc: '+95 Nội Năng (tăng mạnh Khiên & Trị Liệu)', bonuses: { mp: 95 } },
      { n: 'Quân Tử Bất Khuất', desc: '+170 Sinh Lực & +14 Phòng Thủ', bonuses: { hp: 170, def: 14 } },
    ],
  }),

  // ===== 21. HỖN ĐỘN CỔ PHÁI — [Đỡ Đòn + AD] (#23 trong 23 phái!) =====
  buildFaction({
    id: 'hondon', n: 'Hỗn Độn Cổ Phái', element: 'Hỗn Nguyên', roleTag: 'Đỡ Đòn + AD', mobaClass: 'Đỡ Đòn + AD', archetype: 'tank_ad',
    sprite: 'hero_u_lan', weaponSprite: 'weapon_hondon',
    c: '#ce93d8', d: 'Pháo đài di động Đỡ Đòn + Xạ Thủ: tán xạ đẩy lùi, bật khiên vừa đi vừa bắn, tường chắn đạn, đòn bắn cộng % HP & Đại Pháo Khai Thiên', rng: 1, basicRange: 330,
    baseStats: { baseHP: 224, baseMP: 118, baseAtk: 20, baseSkillAtk: 19, baseDef: 15, critRate: 10, critDmg: 168, moveSpeed: 148, attackSpeed: 1.04, armorPen: 0.20, lifeSteal: 0.04, dmgReduction: 0.15, attackRange: 330 },
    statGrowth: { hp: 31, mp: 14, atk: 3.9, skillAtk: 3.7, def: 1.95 },
    statRatings: { dmg: 84, surv: 92, cc: 75, mob: 42 },
    visualSignature: { motion: 'chaos_vortex', coreColor: '#ffd54f', rimColor: '#6a1b9a', particleColor: '#b0bec5', particleShape: 'chaos_orb', audioStyle: 'void', glyph: '混' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'hd_s1_glass_shard_space_snap', n: 'Hỗn Mang Xé Góc', tagLabel: 'Kính không gian · 1 Hệ Thích Ứng', dmgSummary: '185% Công · Xé nứt tam giác không gian sắc gọn', shapeLabel: 'Mảnh kính tam giác tím-vàng', c: 14, cd: 4.2, d: 1.85, range: 260, aoeRadius: 210, coneDeg: 95, desc: 'Chém tạo mảnh tam giác kính không gian vỡ nứt lóe viền tím-vàng rồi co nổ nhẹ, gây sát thương sắc gọn theo đúng hệ công cao nhất.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'hd_s2_vertical_void_rift_absorb', n: 'Vết Nứt Hấp Thu', tagLabel: 'Khe Đen Hấp Thu · Xung Phản', dmgSummary: 'Khiên 22% HP · Phản xung sóng 135% Công', shapeLabel: 'Khe đen dựng đứng hút ánh sáng', c: 18, cd: 9.0, d: 1.35, range: 190, shieldPct: 0.22, shieldDur: 4.0, reflectPct: 0.30, novaDmg: true, desc: 'Mở khe đen dựng đứng hút méo ánh sáng tạo khiên hấp thụ ngắn và bung trả xung sóng bụi xám-tím lên kẻ địch xung quanh.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'hd_s3_offcenter_void_pulse_punch', n: 'Phá Giới Quyền Kình', tagLabel: 'Quyền Kình Lệch Tâm · Xuyên Giáp/Kháng', dmgSummary: '210% Công · Đẩy giật · Xuyên 25% Giáp/Kháng', shapeLabel: 'Sóng méo kép kèm tia rạn vàng-đen', c: 18, cd: 6.2, d: 2.1, range: 270, width: 78, knockback: 85, armorPen: 0.25, magicPen: 0.25, armorBreakDur: 3.5, desc: 'Tung nắm đấm nén tạo vòng sóng méo không khí kép lệch tâm đẩy giật địch và xuyên 25% Giáp/Kháng.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'hd_s4_reverse_hourglass_field', n: 'Thời Không Trì Trệ', tagLabel: 'Đồng Hồ Cát Ngược · Làm Chậm Mạnh', dmgSummary: '165% Công theo nhịp · Làm chậm mạnh 4.5s', shapeLabel: 'Đồng hồ cát không gian chảy ngược', c: 22, cd: 10.0, d: 1.65, s: 3.2, range: 350, aoeRadius: 195, dotDur: 4.8, desc: 'Đặt Đồng Hồ Cát Không Gian lơ lửng tỏa dải cát tím trôi ngược làm chậm mạnh tốc chạy/tốc đánh và gây sát thương theo nhịp.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'hd_s5_3_shadow_gold_tendrils', n: 'Thiên Ngoại Xúc Tua', tagLabel: '3 Xúc Tua Bóng · Kéo Tâm', dmgSummary: '220% Công 3 hướng · Kéo nhẹ về trung tâm', shapeLabel: '3 dải khói đen viền vàng quất dồn', c: 24, cd: 8.5, d: 2.2, range: 360, aoeRadius: 180, pullDir: 'in', s: 1.5, desc: 'Từ bóng dưới lưng địch trồi 3 dải khói đen xoắn viền vàng quất dồn từ 3 hướng và kéo nhẹ mục tiêu về tâm.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'hd_s6_singularity_compress_double_nova', n: 'Khai Thiên Phá Hỗn Độn', tagLabel: 'Tuyệt Kỹ · Hố Đen Nén Nổ Kép', dmgSummary: '360% Công AoE · Hút tâm rồi nổ 2 làn sóng', shapeLabel: 'Điểm đen nén 0.4s nổ vỏ vàng-tím', c: 52, cd: 21.0, d: 3.6, range: 380, aoeRadius: 240, pullDir: 'in', stunDur: 1.1, armorBreakDur: 4.0, desc: 'Tụ điểm đen đặc hút bụi sáng vào tâm rồi nổ bung vỏ nứt vàng-tím thành 2 làn sóng không gian đối lập (1 hệ thích ứng duy nhất + Crit).' },
    ],
    passives: [
      { n: 'Hỗn Độn Thanh Liên', desc: '+18 Công Vật Lý, +18 Nội Công & +200 Sinh Lực', bonuses: { atk: 18, skillAtk: 18, hp: 200 } },
      { n: 'Đạo Nguyên Pháp Nhãn', desc: '+15 Phòng Thủ & +7% Bạo Kích', bonuses: { def: 15, crit: 7 } },
    ],
  }),

  // ===== 22. DƯỢC VƯƠNG CỐC — [Đấu Sĩ + Support] (#21 trong 23 phái!) =====
  buildFaction({
    id: 'duocvuong', n: 'Dược Vương Cốc (Đan Võ Song Tu)', element: 'Dược Hỏa', roleTag: 'Đấu Sĩ + Support', mobaClass: 'Đấu Sĩ + Support', archetype: 'fighter_support',
    sprite: 'hero_linh_dao', weaponSprite: 'weapon_duocvuong',
    c: '#26c6da', d: 'Chiến Kỳ & Gánh Sát Thương: cắm Chiến Kỳ +18% Công & +20% Hút Máu đội, nối dây Đan Tâm gánh 35% sát thương hộ đồng minh & tường phản đạn đại hồi phục', rng: 0, basicRange: 210, basicAimType: 'cone',
    baseStats: { baseHP: 214, baseMP: 144, baseAtk: 13, baseSkillAtk: 13, baseDef: 14, critRate: 7, critDmg: 152, moveSpeed: 160, attackSpeed: 1.02, armorPen: 0.08, lifeSteal: 0.06, dmgReduction: 0.14, attackRange: 210, supportFactor: 1.24 },
    statGrowth: { hp: 30, mp: 18, atk: 2.4, skillAtk: 2.5, def: 1.85 },
    statRatings: { dmg: 62, surv: 94, cc: 79, mob: 53 },
    visualSignature: { motion: 'alchemy_flame', coreColor: '#ffab40', rimColor: '#00acc1', particleColor: '#69f0ae', particleShape: 'pill_fire', audioStyle: 'alchemy', glyph: '丹' },
    skills: [
      { mechanic: 'cone_slash', vfxRecipeId: 'dv_s1_herb_mist_dual_fan', n: 'Linh Thảo Tán Sương', tagLabel: 'Quạt Sương · Hồi HP / Giảm Chính Xác', dmgSummary: '75% Công · Hồi nhẹ HP đội · Làm mờ địch', shapeLabel: 'Quạt bụi lá thuốc & sương xanh', c: 14, cd: 4.2, d: 0.75, range: 235, aoeRadius: 235, coneDeg: 115, s: 1.2, enemyDebuff: { key: 'duoc_mist', duration: 3.5, enemyWeakenPct: 0.14 }, supportPkg: { buffKey: 'duoc_mist_heal', label: 'Linh Thảo (Hồi nhẹ HP)', radius: 280, healMult: 0.75, effects: { duration: 3.0, defPct: 0.08 } }, desc: 'Ném bụi lá thuốc mịn bay thành quạt sương xanh mát: chạm bản thân/đồng minh hồi nhẹ HP, chạm địch gây ST nhẹ và làm mờ giảm chính xác.' },
      { mechanic: 'tether_link', vfxRecipeId: 'dv_s2_jade_gourd_stream_heal', n: 'Hồ Lô Hồi Sinh', tagLabel: 'Hồ Lô Ngọc · Đại Hồi Đơn + HoT', dmgSummary: '0% ST · Hồi HP đơn lớn + Hồi tiếp 2s', shapeLabel: 'Hồ lô nghiêng rót suối ngọc sáng', c: 18, cd: 7.5, d: 0, range: 380, tetherDur: 2.2, supportPkg: { buffKey: 'duoc_gourd', label: 'Hồ Lô Hồi Sinh (Đại Hồi HP · HoT)', radius: 380, maxLowHpTargets: 1, healMult: 1.85, hotMult: 0.45, effects: { duration: 2.2 } }, desc: 'Nghiêng Hồ Lô Ngọc rót dòng nước suối uốn lượn thẳng lên đầu đồng minh thấp máu nhất (hoặc bản thân khi solo) hồi lượng HP lớn kèm hồi tiếp 2s.' },
      { mechanic: 'shield_taunt_reflect', vfxRecipeId: 'dv_s3_8petal_lotus_cleanse', n: 'Thanh Tâm Giải Độc', tagLabel: 'Sen 8 Cánh · Giải Sạch Bất Lợi', dmgSummary: '0% ST · Giải độc/choáng/chậm/câm + Hồi HP', shapeLabel: 'Bông sen hồng 8 cánh nâng sương trắng', c: 18, cd: 8.5, d: 0, range: 340, shieldPct: 0.10, shieldDur: 3.0, cleanse: true, supportPkg: { buffKey: 'duoc_cleanse', label: 'Thanh Tâm (Giải Độc · Miễn Chậm)', radius: 340, cleanse: true, healMult: 0.95, effects: { duration: 3.5, moveSpeedPct: 0.18, defPct: 0.12 } }, desc: 'Bông sen hồng 8 cánh nở bung dưới gót nâng luồng sương trắng giải sạch độc/choáng/chậm/câm lặng, tạo miễn chậm ngắn và hồi nhẹ HP.' },
      { mechanic: 'ground_zone', vfxRecipeId: 'dv_s4_tripod_furnace_warmth', n: 'Đan Lư Sưởi Ấm', tagLabel: 'Lò Luyện Đan · Hồi HP & MP + Gánh 35% ST', dmgSummary: '0% ST · Vùng hồi HP & MP quanh lò + Gánh 35% ST', shapeLabel: 'Lò đan 3 chân tỏa khói thảo dược', c: 22, cd: 11.0, d: 0, range: 340, aoeRadius: 215, dotDur: 6.0, zoneAllyHealMult: 0.42, zoneAllyCleanse: false, supportPkg: { buffKey: 'duoc_share', label: 'Đan Lư (Hồi HP/MP · Gánh 35% ST)', radius: 360, shieldMult: 1.25, shieldDur: 5.0, healMult: 0.85, zoneMpPct: 0.04, effects: { duration: 5.5, dmgShareToCaster: 0.35, dmgReductionPct: 0.18 } }, desc: 'Đặt Lò Luyện Đan ba chân bốc khói thuốc ấm tỏa vùng hồi dần cả HP & MP cho bản thân/đồng đội đồng thời gánh 35% sát thương hộ đội.' },
      { mechanic: 'line_pierce', vfxRecipeId: 'dv_s5_drifting_lotus_petals', n: 'Hương Hoa Bách Thảo', tagLabel: 'Cánh Sen Trôi · Hồi HP / Giảm Công Địch', dmgSummary: '85% Công · Hồi nhẹ HP đội · Giảm 18% công địch', shapeLabel: 'Đàn cánh hoa sen hồng-trắng theo gió', c: 20, cd: 6.5, d: 0.85, range: 380, width: 72, enemyDebuff: { key: 'duoc_weaken', duration: 4.0, enemyWeakenPct: 0.18 }, supportPkg: { buffKey: 'duoc_petals', label: 'Hương Hoa (Hồi nhẹ HP)', radius: 340, healMult: 0.70, effects: { duration: 3.5, moveSpeedPct: 0.12 } }, desc: 'Thả đàn cánh hoa sen hồng-trắng trôi xoay ngang theo gió: chạm đồng minh nở sáng hồi nhẹ HP, chạm địch gây ST nhẹ và giảm công ngắn hạn.' },
      { mechanic: 'multi_wave_or_execute', vfxRecipeId: 'dv_s6_immortal_pill_3halo_rain', n: 'Cửu Chuyển Hoàn Hồn Đan', tagLabel: 'Tuyệt Kỹ · Tiên Đan Mưa Sương Ngọc', dmgSummary: '0% ST · Đại hồi HP diện rộng + Lá chắn sinh mệnh', shapeLabel: 'Tiên đan 3 vòng hào quang thả mưa ngọc', c: 46, cd: 20.0, d: 0, range: 380, aoeRadius: 260, cleanse: true, supportPkg: { buffKey: 'duoc_ult', label: 'Hoàn Hồn Đan (Đại Hồi + Khiên Sinh Mệnh)', radius: 420, healMult: 2.35, shieldMult: 1.75, shieldDur: 5.5, cleanse: true, effects: { duration: 5.5, defPct: 0.22 } }, desc: 'Tiên đan ngọc xanh-vàng quay trên cao giữa 3 vòng hào quang cánh hoa thả mưa giọt sương ngọc đại hồi HP và bọc lá chắn sinh mệnh cho cả đội.' },
    ],
    passives: [
      { n: 'Dược Vương Thánh Thể', desc: '+220 Sinh Lực & +80 Nội Năng', bonuses: { hp: 220, mp: 80 } },
      { n: 'Đan Hỏa Luyện Tâm', desc: '+18 Phòng Thủ & +12 Tốc Độ', bonuses: { def: 18, spd: 12 } },
    ],
  }),
];

export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));

export function getFactionByIndex(idx = 0) {
  return FACTIONS[idx] || FACTIONS[0];
}
