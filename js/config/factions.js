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

function makeSkill(factionId, slotIdx, cfg) {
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
  const activeSkills = def.skills.map((s, idx) => makeSkill(def.id, idx, s));
  const passives = def.passives.map((p, idx) => makePassive(def.id, idx, p));
  return {
    id: def.id,
    n: def.n,
    element: def.element,
    roleTag: def.roleTag,
    mobaClass: def.mobaClass || def.roleTag,
    archetype: def.archetype,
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
    baseStats: def.baseStats,
    statGrowth: def.statGrowth,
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
    c: '#69f0ae', d: 'Móc kéo dây leo, trói rễ, dựng hàng rào gai & truyền sinh lực đồng đội', rng: 0, basicRange: 215,
    baseStats: { baseHP: 184, baseMP: 122, baseAtk: 13, baseSkillAtk: 19, baseDef: 10, critRate: 6, critDmg: 150, moveSpeed: 156, attackSpeed: 1.0, armorPen: 0.06, lifeSteal: 0.06, dmgReduction: 0.07, attackRange: 215 },
    statGrowth: { hp: 25, mp: 16, atk: 3.0, skillAtk: 3.8, def: 1.35 },
    statRatings: { dmg: 64, surv: 84, cc: 96, mob: 46 },
    visualSignature: { motion: 'whip_lash', coreColor: '#b9f6ca', rimColor: '#00c853', particleColor: '#69f0ae', particleShape: 'leaf', audioStyle: 'nature', glyph: '藤' },
    skills: [
      { mechanic: 'hook_pull', n: 'Lam Ngân Quất Roi', tagLabel: 'Móc kéo', dmgSummary: '130% Công · Kéo giật địch về gần', shapeLabel: 'Đường thẳng tầm xa', c: 18, cd: 7.5, d: 1.3, range: 380, width: 45, desc: 'Quất dây leo dài thẳng tới hướng chuột gây 130% Công và kéo giật kẻ địch đầu tiên về gần mình.' },
      { mechanic: 'line_pierce', n: 'Triền Nhiễu Địa Đằng', tagLabel: 'Xuyên thẳng · Trói', dmgSummary: '145% Công · Trói chân 1.6s', shapeLabel: 'Vệt rễ thẳng', c: 18, cd: 6.5, d: 1.45, s: 2.2, range: 340, width: 65, desc: 'Dây gai trồi từ đất chạy thành vệt dài gây 145% Công & trói cứng chân 1.6s mọi địch trên đường.' },
      { mechanic: 'tether_link', n: 'Dây Leo Sinh Mệnh', tagLabel: 'Dây nối hút máu', dmgSummary: 'Hút 60% Công/s · Truyền hồi máu đội', shapeLabel: 'Dây nối tầm xa', c: 22, cd: 8.5, d: 1.6, range: 340, tetherEnemy: true, tetherDur: 3.5, lifesteal: 0.6, desc: 'Nối dây xanh ngọc vào 1 địch trong 3.5s: hút sinh lực liên tục và chuyển hóa hồi máu cho bản thân & đồng đội.' },
      { mechanic: 'wall_barrier', n: 'Lam Ngân Bích Lũy', tagLabel: 'Tường gai chắn đường', dmgSummary: 'Chặn bước 4s · Gây chảy máu', shapeLabel: 'Tường ngang', c: 24, cd: 11.0, d: 1.1, range: 320, wallWidth: 230, wallDur: 4.0, desc: 'Dựng hàng rào dây leo gai dày chặn bước đi kẻ địch 4s và gây chảy máu nếu chạm vào.' },
      { mechanic: 'volley_fan', n: 'Thảo Mộc Tái Sinh', tagLabel: 'Sóng hạt hình quạt', dmgSummary: '90% Công địch · Hồi 150% Công đồng minh', shapeLabel: 'Hình quạt rộng', c: 24, cd: 9.0, d: 1.15, fanCount: 5, coneDeg: 90, range: 320, healAlliesPct: 0.22, desc: 'Tỏa 5 hạt sáng xanh rẽ quạt: trúng địch gây sát thương & giảm công, trúng đồng minh hồi phục sinh lực lớn.' },
      { mechanic: 'ground_zone', n: 'Lam Ngân Hoàng Tuyệt Vực', tagLabel: 'Tuyệt Kỹ · Rừng dây leo', dmgSummary: '310% Công · Hất tung 1.2s', shapeLabel: 'Vùng rừng thả chọn', c: 48, cd: 20.0, d: 3.1, dotDur: 3.5, s: 3.2, range: 360, aoeRadius: 220, desc: 'Rừng dây leo hoàng kim mọc kín vùng chỉ định 3.5s, hất tung 1.2s ngay khi mọc và gây 310% Công tổng.' },
    ],
    passives: [
      { n: 'Sinh Cơ Bất Tuyệt', desc: '+150 Sinh Lực tối đa & +10 Phòng Thủ', bonuses: { hp: 150, def: 10 } },
      { n: 'Mộc Linh Tụ Khí', desc: '+16 Nội Công & +35 Nội Năng', bonuses: { skillAtk: 16, mp: 35 } },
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
      { mechanic: 'cone_slash', n: 'Loạn Phi Phong', tagLabel: 'Quét quạt tích tầng', dmgSummary: '155% Công · Tích tầng +12% Công', shapeLabel: 'Hình quạt cận chiến', c: 14, cd: 3.2, d: 1.55, range: 165, aoeRadius: 165, coneDeg: 140, stackTag: 'hammer', stackApply: 1, desc: 'Quét đại chùy cung 140° gây 155% Công, tích tầng tăng thêm +12% Công tối đa 3 tầng.' },
      { mechanic: 'line_pierce', n: 'Địa Chấn Liệt Sơn', tagLabel: 'Rãnh nứt hất tung', dmgSummary: '190% Công · Hất tung 1s · Phá 30% giáp', shapeLabel: 'Đường thẳng tầm trung', c: 20, cd: 7.0, d: 1.9, s: 2.0, range: 290, width: 75, armorBreakDur: 4.5, armorPenBonus: 0.30, desc: 'Đập chùy tạo vết nứt đất dài thẳng phía trước gây 190% Công, hất tung 1s & phá 30% giáp địch.' },
      { mechanic: 'shield_taunt_reflect', n: 'Hạo Thiên Hộ Thể', tagLabel: 'Khiên Đỡ Đòn', dmgSummary: 'Khiên 16% HP · Miễn chậm · Nổ 130% Công', shapeLabel: 'Quanh thân', c: 24, cd: 10.0, d: 1.3, range: 160, aoeRadius: 160, shieldPct: 0.16, shieldDur: 4.0, fullGuard: true, novaDmg: true, desc: 'Bật giáp hắc kim hấp thụ 16% HP tối đa & miễn làm chậm 3.5s, chấn nổ 130% Công quanh thân.' },
      { mechanic: 'aa_steroid', n: 'Xoay Chùy Cuồng Bạo', tagLabel: 'Xoay 360° vừa đi vừa quay', dmgSummary: '6×65% Công · Hút 15% máu', shapeLabel: 'Quanh thân di chuyển', c: 26, cd: 9.0, d: 2.2, range: 155, aoeRadius: 155, steroidDur: 2.6, whirlwindDur: 2.4, lifesteal: 0.15, desc: 'Xoay đại chùy liên tục quanh người trong 2.4s (vẫn di chuyển tự do), gây sát thương liên hoàn & hút 15% máu.' },
      { mechanic: 'aa_steroid', n: 'Tích Lực Phá Giáp', tagLabel: 'Cường hóa đòn nặng', dmgSummary: '270% Công · Xuyên 50% giáp · Choáng 1s', shapeLabel: 'Đòn cận chiến', c: 20, cd: 8.0, d: 2.7, range: 165, steroidDur: 4.5, bonusDmgMult: 0.85, armorPenBonus: 0.50, thirdHitEffect: 'stun', desc: 'Nạp lực vào đại chùy: cường hóa đòn đánh xuyên 50% giáp và làm choáng mục tiêu 1s.' },
      { mechanic: 'multi_wave_or_execute', n: 'Đại Tu Di Chùy', tagLabel: 'Tuyệt Kỹ · Trảm Quyết', dmgSummary: '380% Công + 12% HP đã mất', shapeLabel: 'Bổ thẳng từ trời', c: 50, cd: 20.0, d: 3.8, s: 3.0, range: 260, aoeRadius: 200, executeMissingPct: 0.12, armorBreakDur: 5.0, desc: 'Giáng đại chùy đen đỏ khổng lồ từ trên trời dọc xuống gây 380% Công + 12% HP đã mất & làm chậm 3s.' },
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
      { mechanic: 'chain_bounce', n: 'Hỏa Cầu Liên Đạn', tagLabel: 'Cầu lửa nảy nổ', dmgSummary: '160% Công · Tách tia nảy 3 địch', shapeLabel: 'Đường thẳng nảy chuỗi', c: 14, cd: 3.5, d: 1.6, chainCount: 4, range: 400, stackTag: 'burn', stackApply: 1, desc: 'Bắn cầu lửa bay thẳng nổ 160% Công, tách tia lửa nảy sang 3 kẻ địch lân cận.' },
      { mechanic: 'beam_channel', n: 'Phần Thiên Hỏa Tuyến', tagLabel: 'Tia laser lửa', dmgSummary: '4×65% Công · Thiêu đốt 3s', shapeLabel: 'Dải tia thẳng xa', c: 22, cd: 7.0, d: 2.6, beamDur: 1.2, range: 420, width: 65, stackTag: 'burn', stackApply: 1, desc: 'Quét một tia lửa rực theo hướng chuột trong 1.2s gây sát thương liên tục & thiêu đốt.' },
      { mechanic: 'wall_barrier', n: 'Phượng Dực Hỏa Tường', tagLabel: 'Lướt + Tường lửa', dmgSummary: 'Đốt 75% Công/s trong 4s', shapeLabel: 'Lướt & Tường lửa', c: 24, cd: 9.0, d: 1.5, range: 220, dashBeforeWall: 220, wallWidth: 210, wallDur: 4.0, desc: 'Lướt ngang để lại vệt tường lửa cháy rực 4s đốt cháy mọi kẻ địch đi ngang qua.' },
      { mechanic: 'multi_wave_or_execute', n: 'Liệt Diễm Lưu Tinh', tagLabel: 'Mưa thiên thạch theo vệt', dmgSummary: '5 quả × 115% Công nối tiếp', shapeLabel: 'Dải mưa tầm xa', c: 28, cd: 8.5, d: 3.2, waveCount: 5, waveSpan: 260, waveRadius: 110, range: 420, desc: 'Gọi 5 quả cầu lửa rơi nối tiếp dọc theo vệt dài tại hướng chuột, nổ liên hoàn.' },
      { mechanic: 'shield_taunt_reflect', n: 'Phượng Hoàng Niết Bàn', tagLabel: 'Kén lửa bảo mệnh', dmgSummary: 'Miễn ST 1.5s · Hồi 20% HP · Nổ 180% Công', shapeLabel: 'Quanh thân', c: 34, cd: 16.0, d: 1.8, range: 160, aoeRadius: 160, cocoonInvuln: true, selfHealPct: 0.20, shieldPct: 0.20, shieldDur: 2.5, novaDmg: true, knockback: 95, desc: 'Hóa kén lửa miễn sát thương 1.5s, hồi 20% HP rồi bùng nổ 180% Công đẩy lùi địch áp sát.' },
      { mechanic: 'line_pierce', n: 'Hỏa Phượng Xuyên Vân', tagLabel: 'Tuyệt Kỹ · Đại Phượng Hoàng', dmgSummary: '380% Công · Hất tung dọc hành lang', shapeLabel: 'Hành lang rộng siêu xa', c: 50, cd: 20.0, d: 3.8, s: 2.0, range: 560, width: 160, knockback: 80, desc: 'Phóng đại Phượng Hoàng lửa sải cánh rộng bay xuyên chiến trường gây 380% Công & hất tung dọc đường bay.' },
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
      { mechanic: 'line_pierce', n: 'Kiếm Khí Xuyên Vân', tagLabel: 'Kiếm khí xuyên thấu', dmgSummary: '170% Công · Trúng địch giảm 1s hồi chiêu', shapeLabel: 'Đường thẳng tầm xa', c: 12, cd: 3.0, d: 1.7, range: 360, width: 50, cdRefundOnHit: 1.0, desc: 'Chém 1 đạo kiếm khí bạch kim siêu nhanh gây 170% Công, trúng địch lập tức giảm 1s hồi chiêu.' },
      { mechanic: 'blink_backstab', n: 'Nhất Kiếm Lưu Quang', tagLabel: 'Lướt chém xuyên', dmgSummary: '145% Công · Lướt xuyên đội hình', shapeLabel: 'Đường lướt định hướng', c: 20, cd: 7.5, d: 1.65, range: 250, dashDist: 250, critBonus: 15, desc: 'Lướt thẳng xuyên qua hàng ngũ kẻ địch chém ra vệt kiếm quang sắc lẹm.' },
      { mechanic: 'shield_taunt_reflect', n: 'Kiếm Ý Phản Trảm', tagLabel: 'Tư thế phản đòn', dmgSummary: 'Giảm 60% ST · Phản trảm 220% Công + Choáng', shapeLabel: 'Quanh thân · Phản đòn', c: 22, cd: 9.5, d: 2.2, range: 170, aoeRadius: 170, shieldPct: 0.22, shieldDur: 2.5, reflectPct: 0.55, novaDmg: true, s: 1.4, desc: 'Nhập kiếm thế giảm mạnh sát thương nhận; hễ bị tấn công lập tức phản trảm kiếm khí & làm choáng.' },
      { mechanic: 'aa_steroid', n: 'Thất Sát Liên Kiếm', tagLabel: 'Cường hóa 3 kiếm', dmgSummary: '120% → 140% → 190% Công (Chí mạng)', shapeLabel: 'Cận-trung cường hóa', c: 20, cd: 7.0, d: 1.9, range: 190, steroidDur: 4.5, atkSpdBonus: 0.50, bonusDmgMult: 0.48, thirdHitEffect: 'crit', desc: 'Cường hóa 3 đòn đánh thường kế tiếp thành chém kiếm khí tốc độ cực nhanh, đòn 3 chắc chắn chí mạng.' },
      { mechanic: 'multi_wave_or_execute', n: 'Vạn Kiếm Hành Lang', tagLabel: 'Mưa kiếm hành lang', dmgSummary: '4×75% Công · Gây chảy máu 3s', shapeLabel: 'Hành lang dài', c: 26, cd: 9.0, d: 2.8, waveCount: 4, waveSpan: 280, waveRadius: 90, range: 340, armorBreakDur: 3.0, desc: 'Gọi hàng chục thanh kiếm bạch kim cắm dọc hành lang trước mặt gây sát thương liên hoàn & chảy máu.' },
      { mechanic: 'untargetable_slash', n: 'Nhân Kiếm Hợp Nhất', tagLabel: 'Tuyệt Kỹ · Miễn chọn', dmgSummary: '420% Công · Xuyên 40% giáp', shapeLabel: 'Cắt ngôi sao 5 cánh', c: 48, cd: 19.0, d: 4.2, range: 260, aoeRadius: 260, armorPenBonus: 0.40, critBonus: 20, desc: 'Lướt tốc độ ánh sáng miễn chọn mục tiêu, cắt hình Ngôi Sao 5 Cánh khổng lồ xuyên 40% giáp.' },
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
      { mechanic: 'stealth_empower', n: 'Ẩn Thân U Ảnh', tagLabel: 'Tàng hình + Chí mạng', dmgSummary: 'Ẩn 3s · +35% Tốc · Đòn kế 220% Chí mạng', shapeLabel: 'Bản thân · Ẩn thân', c: 18, cd: 8.0, d: 2.2, range: 120, stealthDur: 3.0, empowerMult: 2.2, desc: 'Tàng hình 3s, tăng 35% tốc chạy; đòn đánh thoát tàng hình gây 220% Công chắc chắn Chí mạng.' },
      { mechanic: 'blink_backstab', n: 'Ảnh Bộ Đột Kích', tagLabel: 'Tốc biến sau lưng', dmgSummary: '165% Công · Làm chậm 40%', shapeLabel: 'Tốc biến sau mục tiêu', c: 18, cd: 6.5, d: 1.65, s: 2.0, range: 280, dashDist: 280, blinkBehind: true, critBonus: 20, desc: 'Biến mất và xuất hiện ngay sau lưng mục tiêu gần con trỏ nhất đâm xuyên giáp & làm chậm 40%.' },
      { mechanic: 'cone_slash', n: 'Ma Trảo Liên Trảm', tagLabel: 'Chém chữ X 2 nhịp', dmgSummary: '2×115% Công · Gắn Dấu Ấn U Minh', shapeLabel: 'Hình quạt hẹp cận chiến', c: 14, cd: 4.0, d: 2.3, multiHit: 2, range: 140, aoeRadius: 140, coneDeg: 100, stackTag: 'shadow', stackApply: 2, desc: 'Rạch 2 vết cào tím đen chữ X cực nhanh gây 2×115% Công và gắn Dấu Ấn U Minh 4s.' },
      { mechanic: 'boomerang', n: 'Huyết Ảnh Tiêu', tagLabel: 'Phi tiêu Boomerang', dmgSummary: 'Đi 110% · Về 145% Công', shapeLabel: 'Đường thẳng hai chiều', c: 16, cd: 5.5, d: 2.1, range: 340, desc: 'Phóng phi tiêu bay ra 110% Công rồi uốn vòng bay ngược về 145% Công, giảm hồi chiêu Ảnh Bộ.' },
      { mechanic: 'multi_wave_or_execute', n: 'Đoạt Mệnh Phá Ấn', tagLabel: 'Kích nổ · Trảm Quyết', dmgSummary: '180% Công + 16% HP đã mất · Hạ địch hồi 70% CD', shapeLabel: 'Kết liễu mục tiêu', c: 24, cd: 10.0, d: 1.8, range: 240, aoeRadius: 130, stackTag: 'shadow', stackDetonate: true, executeMissingPct: 0.16, resetCdOnKillSlot: 1, desc: 'Bóp nát Dấu Ấn kết liễu mục tiêu; hạ gục địch lập tức hồi 70% thời gian chiêu Ảnh Bộ.' },
      { mechanic: 'untargetable_slash', n: 'U Minh Bách Trảm', tagLabel: 'Tuyệt Kỹ · Miễn chọn', dmgSummary: '5×95% Công (475% tổng) · Miễn ST 0.9s', shapeLabel: 'Cắt zigzag toàn vùng', c: 45, cd: 18.0, d: 4.75, range: 220, aoeRadius: 220, lifesteal: 0.20, desc: 'Hóa bóng đen miễn chọn mục tiêu trong 0.9s, cắt 5 nhát sáng tím chéo qua toàn bộ địch trong tầm.' },
    ],
    passives: [
      { n: 'Ám Ảnh Thân Pháp', desc: '+30 Tốc Độ & +12% Bạo Kích', bonuses: { spd: 30, crit: 12 } },
      { n: 'Thệ Hồn Miêu Trảo', desc: '+18 Công Vật Lý', bonuses: { atk: 18 } },
    ],
  }),

  // ===== 5. CỬU BẢO LƯU LY THÁP — [Support / Trợ Thủ Thuần] =====
  buildFaction({
    id: 'cuubaoluuly', n: 'Cửu Bảo Lưu Ly Tháp', element: 'Quang', roleTag: 'Support / Trợ Thủ Thuần', mobaClass: 'Support / Trợ Thủ Thuần', archetype: 'pure_support',
    sprite: 'hero_linh_dao', weaponSprite: 'visual_wpn_3',
    c: '#ffd54f', d: 'Trợ thủ số 1 đại lục: nối dây buff, boomerang hồi máu, giải khống, cắm Bảo Tháp & bảo kê bất tử', rng: 1, basicRange: 345,
    baseStats: { baseHP: 192, baseMP: 154, baseAtk: 10, baseSkillAtk: 16, baseDef: 12, critRate: 5, critDmg: 145, moveSpeed: 156, attackSpeed: 0.96, armorPen: 0.04, lifeSteal: 0.02, dmgReduction: 0.11, attackRange: 345 },
    statGrowth: { hp: 27, mp: 21, atk: 2.2, skillAtk: 3.0, def: 1.6 },
    statRatings: { dmg: 46, surv: 93, cc: 78, mob: 44 },
    visualSignature: { motion: 'pagoda_halo', coreColor: '#ffffff', rimColor: '#ffd740', particleColor: '#80deea', particleShape: 'prism', audioStyle: 'holy', glyph: '塔' },
    skills: [
      { mechanic: 'tether_link', n: 'Nhất Viết Lực — Dây Ánh Sáng', tagLabel: 'Dây nối tăng công đội', dmgSummary: '+28% Công · +25% Tốc chạy 6s', shapeLabel: 'Dây nối đồng đội', c: 18, cd: 7.0, d: 1.0, range: 400, tetherDur: 6.0, partyBuffPct: 0.28, desc: 'Nối dây quang mang tới đồng đội gần chuột nhất (hoặc tự buff) trong 6s tăng +28% Công & +25% Tốc chạy.' },
      { mechanic: 'boomerang', n: 'Nhị Viết Tốc — Quang Luân', tagLabel: 'Boomerang hồi máu', dmgSummary: 'Địch 105% Công · Đồng đội hồi 140% Công', shapeLabel: 'Đường thẳng hai chiều', c: 18, cd: 6.0, d: 1.35, s: 2.0, range: 380, healOnReturn: 0.18, desc: 'Phóng luân ánh sáng xuyên địch làm chậm 35%; lượt bay về hồi phục sinh lực cho bản thân & đồng đội.' },
      { mechanic: 'shield_taunt_reflect', n: 'Tam Viết Hồn — Tịnh Hóa', tagLabel: 'Giải khống + Khiên đội', dmgSummary: 'Thanh tẩy toàn bộ · Khiên 28% HP 4s', shapeLabel: 'Sóng sáng quanh thân', c: 26, cd: 11.0, d: 0.8, range: 260, aoeRadius: 260, cleanse: true, shieldPct: 0.28, shieldDur: 4.0, fullGuard: true, desc: 'Xóa sạch toàn bộ choáng/trói/độc/câm lặng cho bản thân & đồng đội, cấp Khiên ánh sáng 4s.' },
      { mechanic: 'summon_or_trap', n: 'Tứ Viết Ngự — Quang Tháp', tagLabel: 'Cắm cọc Bảo Tháp', dmgSummary: 'Tồn tại 7s · +30% Giáp & hồi máu/s', shapeLabel: 'Đặt Bảo Tháp tầm xa', c: 30, cd: 13.0, d: 1.0, range: 320, aoeRadius: 210, summonType: 'pagoda', summonName: 'Lưu Ly Bảo Tháp', summonDur: 7.0, summonPower: 0.8, desc: 'Triệu hồi Bảo Tháp Lưu Ly tồn tại 7s liên tục chiếu tia tăng giáp & hồi sinh lực quanh tháp.' },
      { mechanic: 'line_pierce', n: 'Ngũ Viết Công — Trầm Mặc', tagLabel: 'Tia câm lặng thẳng', dmgSummary: '115% Công · Câm lặng 1.8s', shapeLabel: 'Đường thẳng tầm xa', c: 22, cd: 9.0, d: 1.15, range: 380, width: 55, silenceDur: 1.8, desc: 'Phóng cột tia sáng hẹp làm Câm Lặng 1.8s (cấm địch dùng chiêu) & gây 115% Công.' },
      { mechanic: 'tether_link', n: 'Cửu Bảo Chân Thân', tagLabel: 'Tuyệt Kỹ · Bất tử cứu đội', dmgSummary: 'Không thể hạ gục 2.5s · Đại hồi phục', shapeLabel: 'Bảo kê toàn đội', c: 50, cd: 24.0, d: 1.2, range: 420, tetherDur: 2.5, undyingDur: 2.5, selfHealPct: 0.36, cleanse: true, desc: 'Cấp trạng thái Không Thể Bị Hạ Gục (HP tối thiểu giữ ở 1) trong 2.5s và đại hồi phục sinh lực.' },
    ],
    passives: [
      { n: 'Lưu Ly Bảo Thể', desc: '+190 Sinh Lực & +16 Phòng Thủ', bonuses: { hp: 190, def: 16 } },
      { n: 'Thất Bảo Linh Tuyền', desc: '+85 Nội Năng & +14 Nội Công', bonuses: { mp: 85, skillAtk: 14 } },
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
      { mechanic: 'wall_barrier', n: 'Thái Cực Phản Đạn Bích', tagLabel: 'Tường phản ngược đạn', dmgSummary: 'Chặn & bắn ngược đạn 160% Công', shapeLabel: 'Tường ngang phản đạn', c: 22, cd: 9.0, d: 1.6, range: 180, wallWidth: 210, wallDur: 3.0, reflectBullets: true, desc: 'Dựng màn trận Thái Cực 3s: hấp thụ toàn bộ đạn của địch rồi bắn ngược tia năng lượng trả lại.' },
      { mechanic: 'boomerang', n: 'Âm Dương Song Luân', tagLabel: 'Boomerang 2 luân', dmgSummary: 'Đi 125% chậm · Về 135% + Khiên', shapeLabel: 'Đường thẳng hai chiều', c: 16, cd: 5.0, d: 1.9, s: 2.0, range: 360, shieldOnReturn: 0.14, desc: 'Phóng 2 thái cực trắng-đen xoắn vào nhau bay ra làm chậm, bay về tạo khiên cho bản thân.' },
      { mechanic: 'hook_pull', n: 'Dẫn Khí Đảo Vị', tagLabel: 'Kéo xa / Đẩy gần', dmgSummary: '150% Công · Xa kéo lại, gần đẩy văng', shapeLabel: 'Đường thẳng tầm trung', c: 20, cd: 7.5, d: 1.5, range: 300, dualPushIfClose: true, desc: 'Trúng địch ở xa thì kéo lại gần, trúng địch sát người thì đẩy bật văng ra xa.' },
      { mechanic: 'shield_taunt_reflect', n: 'Bát Quái Hộ Thân', tagLabel: '4 Phù xoay + Khiên', dmgSummary: '4 phù xoay 70% Công · Khiên 15% HP', shapeLabel: 'Quanh thân xoay tròn', c: 24, cd: 10.0, d: 1.5, range: 145, aoeRadius: 145, shieldPct: 0.15, shieldDur: 4.0, orbitCount: 4, fullGuard: true, desc: 'Tạo 4 phù ấn Bát Quái xoay quanh thân 4s tự đánh địch áp sát và tạo Khiên 15% HP tối đa.' },
      { mechanic: 'beam_channel', n: 'Thái Cực Quang Trụ', tagLabel: 'Tia Âm Dương song song', dmgSummary: '200% Công · Giảm 30% công địch', shapeLabel: 'Dải tia thẳng xa', c: 24, cd: 8.0, d: 2.0, beamDur: 1.0, range: 400, width: 70, desc: 'Bắn dải tia trắng-đen song song gây 200% Công và làm suy yếu sát thương của kẻ địch.' },
      { mechanic: 'ground_zone', n: 'Lưỡng Nghi Đại Trận', tagLabel: 'Tuyệt Kỹ · Trận đồ đảo chiều', dmgSummary: '280% Công · Giảm 50% tốc đánh địch', shapeLabel: 'Vùng trận đồ xoay', c: 48, cd: 21.0, d: 2.8, dotDur: 4.0, s: 3.5, range: 300, aoeRadius: 230, desc: 'Trải trận đồ Thái Cực xoay lớn 4s: giảm mạnh tốc đánh địch & tăng miễn thương cho đồng minh.' },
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
      { mechanic: 'aa_steroid', n: 'Băng Tiễn Liên Xạ', tagLabel: 'Cường hóa đánh thường AD', dmgSummary: '+45% Tốc đánh · Đòn 3 đóng băng 0.8s', shapeLabel: 'Cường hóa tầm xa', c: 20, cd: 8.0, d: 1.35, range: 420, steroidDur: 5.0, atkSpdBonus: 0.45, rangeBonus: 80, bonusDmgMult: 0.35, thirdHitEffect: 'freeze', desc: 'Trong 5s tăng +45% tốc đánh & mở rộng tầm bắn, đòn đánh thứ 3 đóng băng mục tiêu 0.8s.' },
      { mechanic: 'volley_fan', n: 'Ngũ Tiễn Tán Xạ', tagLabel: 'Bắn chùm 5 mũi tên', dmgSummary: '5 mũi × 110% Công · Cộng dồn cự ly gần', shapeLabel: 'Hình quạt 60° tầm xa', c: 16, cd: 4.5, d: 2.3, fanCount: 5, coneDeg: 60, range: 380, desc: 'Phóng 5 mũi tên băng rẽ quạt 60°, trúng nhiều mũi ở cự ly gần cộng dồn sát thương cực lớn.' },
      { mechanic: 'summon_or_trap', n: 'Tuyết Bộ Thoái Thân', tagLabel: 'Nhảy lùi Kiting + Bẫy', dmgSummary: 'Lùi nhanh · Bẫy nổ 140% Công + Trói 1.4s', shapeLabel: 'Nhảy lùi & Bẫy băng', c: 22, cd: 9.0, d: 1.4, s: 2.0, range: 190, jumpBackDist: 190, trapRadius: 75, desc: 'Nhảy giật lùi ngược hướng chuột đồng thời thả 1 Bẫy Băng trói chân kẻ địch đuổi theo.' },
      { mechanic: 'line_pierce', n: 'Xuyên Tâm Hàn Tiễn', tagLabel: 'Tên xuyên giáp thẳng', dmgSummary: '210% Công · Xuyên 35% giáp', shapeLabel: 'Đường thẳng tầm xa', c: 18, cd: 6.0, d: 2.1, range: 480, width: 42, armorPenBonus: 0.35, desc: 'Bắn mũi tên băng mảnh xuyên thấu 35% giáp mọi mục tiêu trên đường bay.' },
      { mechanic: 'chain_bounce', n: 'Băng Phách Tích Năng', tagLabel: 'Tên pha lê nảy chuỗi', dmgSummary: '130% Công × 4 mục tiêu · Làm chậm 30%', shapeLabel: 'Nảy chuỗi tầm xa', c: 22, cd: 7.5, d: 1.65, s: 2.2, chainCount: 4, range: 380, desc: 'Bắn mũi tên pha lê nảy qua 4 kẻ địch liên tiếp và giảm 30% tốc chạy.' },
      { mechanic: 'line_pierce', n: 'Tuyệt Đối Lĩnh Vực Tiễn', tagLabel: 'Tuyệt Kỹ · Xuyên siêu xa', dmgSummary: '340% Công (+50% theo khoảng cách) · Đóng băng 2s', shapeLabel: 'Đường thẳng siêu xa', c: 48, cd: 20.0, d: 3.4, s: 3.0, range: 760, width: 70, snipeScale: true, desc: 'Phóng đại băng tiễn xuyên tầm siêu xa tăng sát thương theo cự ly và đóng băng mục tiêu.' },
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
      { mechanic: 'volley_fan', n: 'Lôi Tiễn Tam Xạ', tagLabel: 'Bắn chùm 3 tia sét', dmgSummary: '3 tia × 115% Công · Tích Lôi Điện', shapeLabel: 'Hình quạt hẹp tầm xa', c: 14, cd: 3.5, d: 2.1, fanCount: 3, coneDeg: 45, range: 370, desc: 'Phóng 3 tia sét rẽ quạt 45° gây 115% Công mỗi tia & tích tầng Lôi Điện quanh thân.' },
      { mechanic: 'blink_backstab', n: 'Thuấn Ảnh Lôi Bộ', tagLabel: 'Lướt tia chớp', dmgSummary: '120% Công · Để lại vệt sét làm chậm 40%', shapeLabel: 'Lướt tốc biến', c: 16, cd: 6.0, d: 1.4, s: 2.0, range: 230, dashDist: 230, desc: 'Hóa tia chớp lướt tức thì về hướng chuột, để lại vệt sét giật và làm chậm kẻ địch.' },
      { mechanic: 'chain_bounce', n: 'Cửu Tiêu Liên Hoàn Lôi', tagLabel: 'Sét giật chuỗi 5 địch', dmgSummary: '160% → 125% Công nảy 5 mục tiêu', shapeLabel: 'Nảy chuỗi ziczac', c: 22, cd: 6.5, d: 1.9, chainCount: 5, range: 380, desc: 'Giật tia sét ziczac nảy liên tiếp qua tối đa 5 kẻ địch gần nhau.' },
      { mechanic: 'tether_link', n: 'Lôi Xích Trói Hồn', tagLabel: 'Dây sét giật choáng', dmgSummary: '75% Công/s · Giữ 2.5s giật choáng 1.4s', shapeLabel: 'Dây sét nối mục tiêu', c: 24, cd: 9.0, d: 1.7, range: 340, tetherEnemy: true, tetherDur: 2.5, stunAtEnd: true, desc: 'Nối tia sét giữa mình và 1 địch trong 2.5s; nếu địch không kịp chạy thoát bị giật choáng 1.4s.' },
      { mechanic: 'beam_channel', n: 'Cửu Thiên Lôi Quang Pháo', tagLabel: 'Tia sét xuyên thẳng', dmgSummary: '240% Công tốc độ ánh sáng', shapeLabel: 'Tia laser tầm xa', c: 26, cd: 8.0, d: 2.4, beamDur: 0.85, range: 460, width: 60, desc: 'Phóng tia sét thẳng tốc độ ánh sáng quét xuyên mọi mục tiêu trên đường chiếu.' },
      { mechanic: 'multi_wave_or_execute', n: 'Lôi Điểu Khóa Mệnh', tagLabel: 'Tuyệt Kỹ · Kết liễu', dmgSummary: '310% Công + 18% HP đã mất · Hạ địch giảm 50% CD', shapeLabel: 'Khóa mục tiêu tầm xa', c: 46, cd: 18.0, d: 3.1, range: 480, aoeRadius: 150, executeMissingPct: 0.18, resetCdOnKillSlot: 5, desc: 'Khóa mục tiêu gần chuột bắn ra đại lôi điểu kết liễu theo % HP đã mất; hạ địch giảm 50% hồi chiêu.' },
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
      { mechanic: 'aa_steroid', n: 'Bích Độc Liên Châm', tagLabel: 'Cường hóa bắn độc AD', dmgSummary: '+40% Tốc đánh · Gắn Kịch Độc (tối đa 5 tầng)', shapeLabel: 'Cường hóa tầm xa', c: 18, cd: 7.0, d: 1.4, range: 390, steroidDur: 5.0, atkSpdBonus: 0.40, rangeBonus: 55, bonusDmgMult: 0.28, stackTag: 'poison', desc: 'Trong 5s tăng +40% tốc đánh, mỗi đòn bắn độc châm gắn 1 tầng Kịch Độc ăn mòn liên tục.' },
      { mechanic: 'cone_slash', n: 'Độc Vụ Phun Quạt', tagLabel: 'Phun hơi độc hình quạt', dmgSummary: '150% Công · Gắn 2 tầng Độc · Giảm 25% giáp', shapeLabel: 'Hình quạt 90°', c: 16, cd: 5.0, d: 1.5, range: 260, aoeRadius: 260, coneDeg: 90, stackTag: 'poison', stackApply: 2, armorBreakDur: 4.0, desc: 'Phun luồng sương độc lục đậm hình quạt 90° gắn ngay 2 tầng Kịch Độc & giảm 25% giáp.' },
      { mechanic: 'chain_bounce', n: 'Xà Ảnh Độc Tiễn', tagLabel: 'Độc xà nảy chuỗi', dmgSummary: '125% Công × 4 địch · Lan truyền tầng độc', shapeLabel: 'Nảy chuỗi tầm xa', c: 20, cd: 7.0, d: 1.45, chainCount: 4, range: 380, spreadPoison: true, stackTag: 'poison', stackApply: 1, desc: 'Phóng độc xà cắn nảy qua 4 mục tiêu và lan truyền toàn bộ tầng Kịch Độc sang địch lân cận.' },
      { mechanic: 'summon_or_trap', n: 'Thiên Cổ Phục Bẫy', tagLabel: 'Đặt ổ độc trùng ẩn', dmgSummary: 'Nổ 170% Công · Trói 1s · +2 tầng Độc', shapeLabel: 'Đặt bẫy tại điểm chuột', c: 22, cd: 8.0, d: 1.7, s: 1.6, range: 340, trapRadius: 75, trapDur: 16, stackTag: 'poison', stackApply: 2, desc: 'Đặt ổ cổ trùng ẩn dưới đất tại điểm chuột: địch giẫm trúng bị nổ độc, trói chân & dính 2 tầng Độc.' },
      { mechanic: 'multi_wave_or_execute', n: 'Dị Độc Bạo Phá', tagLabel: 'Kích nổ Sát Thương Chuẩn', dmgSummary: '95% Công × số tầng Độc (Xuyên 100% giáp)', shapeLabel: 'Xung kích nổ độc tầm xa', c: 24, cd: 9.0, d: 1.5, range: 420, aoeRadius: 240, stackTag: 'poison', stackDetonate: true, armorPenBonus: 0.75, desc: 'Kích nổ tất cả tầng Kịch Độc trên mọi kẻ địch trong tầm dưới dạng Sát Thương Chuẩn xuyên 100% giáp!' },
      { mechanic: 'beam_channel', n: 'Vạn Độc Triều Tôn', tagLabel: 'Tuyệt Kỹ · Sóng thủy triều độc', dmgSummary: '320% Công · Đẩy lùi · Gắn 5 tầng Kịch Độc', shapeLabel: 'Sóng rộng quét thẳng', c: 48, cd: 19.0, d: 3.2, beamDur: 1.25, range: 460, width: 150, knockback: 60, stackTag: 'poison', stackApply: 5, desc: 'Xả con sóng thủy triều độc tím-lục rộng càn quét thẳng về hướng chuột và gắn thẳng 5 tầng Kịch Độc.' },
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
      { mechanic: 'boomerang', n: 'Huyết Đao Hồi Toàn', tagLabel: 'Boomerang huyết đao', dmgSummary: 'Đi 130% · Về 160% Công · Hút 25% máu', shapeLabel: 'Đường thẳng hai chiều', c: 14, cd: 4.5, d: 2.1, range: 320, lifesteal: 0.25, desc: 'Phóng huyết đao xoay bay đi 130% Công, bay về 160% Công và chuyển hóa 25% sát thương thành sinh lực.' },
      { mechanic: 'hook_pull', n: 'Huyết Xích Tróc Nã', tagLabel: 'Móc xích máu kéo', dmgSummary: '140% Công · Kéo áp sát cận chiến', shapeLabel: 'Đường thẳng tầm trung', c: 18, cd: 8.0, d: 1.4, range: 310, pullBoth: true, desc: 'Phóng xích máu trói mục tiêu gây 140% Công rồi kéo giật hai bên áp sát vào nhau.' },
      { mechanic: 'cone_slash', n: 'Khát Máu Cuồng Trảm', tagLabel: 'Quét quạt hút máu', dmgSummary: '175% Công · Hồi 10% HP đã mất mỗi địch', shapeLabel: 'Hình quạt rộng 150°', c: 16, cd: 5.0, d: 1.75, range: 165, aoeRadius: 165, coneDeg: 150, missingHpHealPerHit: 0.10, desc: 'Chém rộng 150° gây 175% Công và hồi ngay 10% HP đã mất cho mỗi kẻ địch trúng đòn.' },
      { mechanic: 'aa_steroid', n: 'Hiến Huyết Ma Thể', tagLabel: 'Hiến máu cuồng hóa', dmgSummary: 'Tế 10% HP → +50% Tốc đánh · +30% Hút máu', shapeLabel: 'Bản thân · Cuồng hóa', c: 0, cd: 10.0, d: 1.4, range: 140, hpSacrificePct: 0.10, steroidDur: 5.0, atkSpdBonus: 0.50, lifesteal: 0.30, desc: 'Tiêu hao 10% HP hiện tại để trong 5s tăng mạnh +50% tốc đánh, +30% hút máu & +25% tốc chạy.' },
      { mechanic: 'blink_backstab', n: 'Huyết Ảnh Đột Kích', tagLabel: 'Lướt xuyên cắt máu', dmgSummary: '160% Công · Vết Thương Sâu', shapeLabel: 'Lướt đường thẳng', c: 20, cd: 7.5, d: 1.6, range: 240, dashDist: 240, armorBreakDur: 4.0, desc: 'Hóa vệt máu lướt thẳng xuyên qua kẻ địch gây 160% Công và giảm 50% khả năng hồi máu địch.' },
      { mechanic: 'multi_wave_or_execute', n: 'Huyết Hải Đoạn Hồn Trảm', tagLabel: 'Tuyệt Kỹ · Trảm Quyết', dmgSummary: '330% Công + 20% HP mất · Kết liễu hồi 25% HP', shapeLabel: 'Nhát chém dọc khổng lồ', c: 45, cd: 18.0, d: 3.3, range: 240, aoeRadius: 170, executeMissingPct: 0.20, healOnKillPct: 0.25, desc: 'Nhảy lên chém thẳng nhát đao đỏ rực khổng lồ gây sát thương kết liễu; hạ địch hồi 25% HP tối đa.' },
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
      { mechanic: 'moving_barrage', n: 'Thanh Phong Liên Phi', tagLabel: 'Vừa chạy vừa bắn (Hayate)', dmgSummary: '7 lưỡi gió × 68% Công trong 2.2s', shapeLabel: 'Liên xạ hướng chuột', c: 16, cd: 5.0, d: 2.6, range: 400, barrageDur: 2.2, barrageShots: 7, desc: 'Trong 2.2s vừa di chuyển tự do vừa bắn liên tiếp 7 lưỡi gió sắc bén về phía con trỏ chuột.' },
      { mechanic: 'blink_backstab', n: 'Ngự Phong Lướt Bước', tagLabel: 'Lướt gió + Đòn kép', dmgSummary: 'Lướt nhanh · Đòn kế bắn 2 phong nhận', shapeLabel: 'Lướt cơ động', c: 16, cd: 6.0, d: 1.4, range: 230, dashDist: 230, nextDualShot: true, desc: 'Lướt gió tức thì về hướng chuột; đòn đánh thường kế tiếp bắn ra 2 phong nhận cùng lúc.' },
      { mechanic: 'chain_bounce', n: 'Phong Nhận Đàn Xạ', tagLabel: 'Phi tiêu nảy chuỗi', dmgSummary: '130% Công × 4 địch · +8% Tốc chạy', shapeLabel: 'Nảy chuỗi tầm xa', c: 18, cd: 6.5, d: 1.55, chainCount: 4, range: 380, desc: 'Ném phi tiêu gió nảy qua 4 mục tiêu, mỗi mục tiêu trúng tăng tốc độ di chuyển.' },
      { mechanic: 'wall_barrier', n: 'Cuồng Phong Tường Đẩy', tagLabel: 'Tường gió đẩy lùi', dmgSummary: 'Đẩy văng địch · Chặn đạn 2.5s', shapeLabel: 'Tường ngang chắn đạn', c: 22, cd: 10.0, d: 1.1, range: 220, wallWidth: 220, wallDur: 2.5, knockback: 160, desc: 'Bật bức tường gió thổi mạnh đẩy văng mọi địch áp sát và chặn đứng đạn tầm xa của địch.' },
      { mechanic: 'aa_steroid', n: 'Tiêu Dao Phong Ấn', tagLabel: 'Cường hóa tốc bắn', dmgSummary: '+50% Tốc đánh · Đòn 3 gây ST Chuẩn 90% Công', shapeLabel: 'Bản thân · Cường hóa', c: 24, cd: 9.0, d: 1.5, range: 360, steroidDur: 4.5, atkSpdBonus: 0.50, bonusDmgMult: 0.35, armorPenBonus: 0.45, desc: 'Trong 4.5s tăng +50% tốc đánh, cứ mỗi đòn thứ 3 phóng cơn gió cắt gây Sát Thương Chuẩn.' },
      { mechanic: 'untargetable_slash', n: 'Bão Tố Thanh Phong', tagLabel: 'Tuyệt Kỹ · Bão phi tiêu', dmgSummary: '8×58% Công (464% tổng) xoay 360°', shapeLabel: 'Xoay bão quanh thân', c: 46, cd: 18.0, d: 4.2, range: 220, aoeRadius: 220, desc: 'Lướt tới điểm chuột rồi xoay tròn phóng mưa phong nhận 360° càn quét toàn bộ chiến trường.' },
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
      { mechanic: 'cone_slash', n: 'Hàng Ma Xung Kích', tagLabel: 'Ủi đẩy hất tung', dmgSummary: '120% Công + 6% HP tối đa · Hất tung 0.8s', shapeLabel: 'Ủi thẳng cận chiến', c: 16, cd: 6.0, d: 1.2, maxHpDmgPct: 0.06, s: 1.4, chargeDist: 165, range: 180, aoeRadius: 155, coneDeg: 105, knockback: 85, desc: 'Lao vai húc văng toàn bộ kẻ địch trên đường đi, gây sát thương theo HP tối đa & hất tung.' },
      { mechanic: 'shield_taunt_reflect', n: 'Sư Tử Hống', tagLabel: 'Khiêu khích 2s', dmgSummary: '95% Công · Ép địch đánh mình 2s', shapeLabel: 'Sóng âm quanh thân', c: 20, cd: 9.0, d: 0.95, range: 170, aoeRadius: 170, tauntRadius: 210, novaDmg: true, desc: 'Gầm vang ép mọi kẻ địch xung quanh buộc quay sang đánh mình và giảm 25% sức công.' },
      { mechanic: 'shield_taunt_reflect', n: 'Kim Chung Tráo', tagLabel: 'Khiên & Phản đòn', dmgSummary: 'Khiên 22% HP · Phản 35% sát thương 4s', shapeLabel: 'Chuông vàng ôm thân', c: 24, cd: 11.0, d: 0, range: 130, shieldPct: 0.22, shieldDur: 4.5, reflectPct: 0.35, fullGuard: true, desc: 'Bao bọc chuông vàng bát giác rực sáng quanh người, chắn 22% HP tối đa & phản 35% sát thương.' },
      { mechanic: 'wall_barrier', n: 'Phật Quang Bích Chướng', tagLabel: 'Tường chữ Vạn chặn đạn', dmgSummary: 'Chặn 100% đạn địch · Chạm gây 80% Công', shapeLabel: 'Tường ngang chắn đạn', c: 26, cd: 12.0, d: 0.8, range: 200, wallWidth: 220, wallDur: 4.2, desc: 'Dựng bức tường chữ Vạn vàng chặn đứng hoàn toàn đường bắn của Xạ Thủ & Pháp Sư địch.' },
      { mechanic: 'shield_taunt_reflect', n: 'Kim Thân Bất Hoại', tagLabel: 'Miễn khống + Hồi phục', dmgSummary: 'Miễn khống 3s · Giảm 45% ST · Hồi 18% HP', shapeLabel: 'Bản thân · Bất hoại', c: 30, cd: 16.0, d: 0, range: 130, cleanse: true, selfHealPct: 0.18, shieldPct: 0.26, shieldDur: 3.5, fullGuard: true, desc: 'Kích hoạt Kim Thân xóa sạch khống chế, giảm mạnh sát thương nhận & hồi phục sinh lực.' },
      { mechanic: 'multi_wave_or_execute', n: 'Như Lai Thần Chưởng', tagLabel: 'Tuyệt Kỹ · Hất tung', dmgSummary: '260% Công + 10% HP tối đa · Choáng 1.5s', shapeLabel: 'Chưởng vàng từ trời', c: 48, cd: 22.0, d: 2.6, maxHpDmgPct: 0.10, s: 2.4, range: 240, aoeRadius: 230, knockback: 95, desc: 'Dấu chưởng vàng khổng lồ từ trời giáng xuống hướng chuột, làm choáng & hất tung cả đội hình địch.' },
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
      { mechanic: 'aa_steroid', n: 'Tinh Quang Tiễn', tagLabel: 'Cường hóa bắn xuyên', dmgSummary: '4 tia sao xuyên thấu 135% Công', shapeLabel: 'Cường hóa tầm siêu xa', c: 16, cd: 5.5, d: 1.35, range: 440, steroidDur: 4.5, atkSpdBonus: 0.30, rangeBonus: 65, bonusDmgMult: 0.35, desc: 'Biến 4 đòn đánh thường kế tiếp thành tia sao bay siêu nhanh xuyên qua nhiều mục tiêu.' },
      { mechanic: 'summon_or_trap', n: 'Song Tinh Liên Tuyến', tagLabel: '2 Sao nối tia Laser', dmgSummary: '210% Công · Làm chậm 40% trong 3.5s', shapeLabel: 'Nối tia laser 2 điểm', c: 22, cd: 8.0, d: 2.1, s: 2.0, range: 420, dualStarLaser: true, desc: 'Thả 2 điểm Tinh Tú tự động bắn tia laser rực sáng cắt ngang qua lại trong 3.5s.' },
      { mechanic: 'line_pierce', n: 'Tinh Vân Xạ Tuyến', tagLabel: 'Bắn tỉa Elsu siêu xa', dmgSummary: '275% Công · Xuyên 40% giáp', shapeLabel: 'Đường thẳng siêu xa', c: 22, cd: 7.0, d: 2.75, range: 680, width: 45, armorPenBonus: 0.40, snipeScale: true, desc: 'Ngắm tia tinh tú rồi bắn phát xuyên thủng tầm siêu xa gây 275% Công & xuyên 40% giáp.' },
      { mechanic: 'summon_or_trap', n: 'Tinh Độn Hoán Vị', tagLabel: 'Nhảy lùi + Sao nổ', dmgSummary: 'Lùi nhanh · Sao nổ 150% Công + Choáng 1s', shapeLabel: 'Nhảy lùi & Bẫy sao', c: 24, cd: 10.0, d: 1.5, s: 1.6, range: 180, jumpBackDist: 180, trapRadius: 85, desc: 'Nhảy lùi giữ vị trí, để lại ngôi sao nổ làm choáng kẻ địch áp sát.' },
      { mechanic: 'volley_fan', n: 'Ngân Hà Tán Xạ', tagLabel: 'Bắn chùm 5 mảnh sao', dmgSummary: '5 mảnh × 110% Công · Hoàn Nội lực', shapeLabel: 'Hình quạt 55° tầm xa', c: 18, cd: 5.0, d: 2.1, fanCount: 5, coneDeg: 55, range: 400, mpRefundPerHit: 4, desc: 'Phóng 5 mảnh sao rẽ quạt 55°, mỗi mảnh trúng địch hoàn lại Nội lực.' },
      { mechanic: 'multi_wave_or_execute', n: 'Cửu Thiên Tinh Vẫn', tagLabel: 'Tuyệt Kỹ · Mưa sao 5 đợt', dmgSummary: '5×95% Công · Phá 30% giáp', shapeLabel: 'Dải mưa sao tầm siêu xa', c: 50, cd: 20.0, d: 4.3, waveCount: 5, waveSpan: 320, waveRadius: 120, range: 480, armorBreakDur: 4.0, desc: 'Gọi 5 cột thiên thạch tinh tú rơi liên hoàn theo vệt dài hướng chuột phá 30% giáp địch.' },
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
    c: '#ffb74d', d: 'Triệu hồi Thiết Giáp Khôi Lỗi chắn đạn, gài Địa Lôi ẩn, nối dây cấp khiên, boomerang bánh răng & lá chắn thép', rng: 1, basicRange: 300,
    baseStats: { baseHP: 204, baseMP: 124, baseAtk: 16, baseSkillAtk: 20, baseDef: 14, critRate: 8, critDmg: 158, moveSpeed: 152, attackSpeed: 1.00, armorPen: 0.14, lifeSteal: 0.02, dmgReduction: 0.12, attackRange: 300 },
    statGrowth: { hp: 29, mp: 16, atk: 3.3, skillAtk: 3.9, def: 1.8 },
    statRatings: { dmg: 72, surv: 87, cc: 85, mob: 45 },
    visualSignature: { motion: 'puppet_string', coreColor: '#ffe082', rimColor: '#8d6e63', particleColor: '#ffb74d', particleShape: 'gear', audioStyle: 'mech', glyph: '機' },
    skills: [
      { mechanic: 'summon_or_trap', n: 'Triệu Hồi Thiết Giáp Khôi Lỗi', tagLabel: 'Triệu hồi Tanker thật', dmgSummary: 'Tồn tại 12s · Đánh 85% Công & Khiêu khích', shapeLabel: 'Triệu hồi tầm trung', c: 26, cd: 11.0, d: 1.2, range: 260, summonType: 'puppet', summonName: 'Thiết Giáp Khôi Lỗi', summonDur: 12.0, summonPower: 1.15, desc: 'Gọi Khôi Lỗi Thiết Giáp tồn tại 12s tự tiến lên đánh cận chiến, chắn đạn & khiêu khích quái.' },
      { mechanic: 'summon_or_trap', n: 'Địa Lôi Cơ Quan', tagLabel: 'Bẫy bánh răng ẩn', dmgSummary: 'Nổ 185% Công · Hất tung 0.9s', shapeLabel: 'Đặt bẫy tại điểm chuột', c: 16, cd: 6.0, d: 1.85, s: 1.6, range: 300, trapRadius: 85, trapDur: 16, desc: 'Đặt bẫy bánh răng tàng hình (tối đa 3 cái): địch giẫm vào nổ tung & bị hất tung.' },
      { mechanic: 'tether_link', n: 'Khôi Lỗi Dây Điều Khiển', tagLabel: 'Dây nối Khiên + Tốc đánh', dmgSummary: 'Khiên 22% HP · +30% Tốc đánh 5s', shapeLabel: 'Dây nối đồng đội / Rối', c: 20, cd: 8.0, d: 1.3, range: 380, tetherDur: 5.0, grantShieldPct: 0.22, partyBuffPct: 0.22, desc: 'Nối dây cơ quan tới Khôi Lỗi hoặc đồng đội cấp Khiên lớn & tăng +30% tốc đánh.' },
      { mechanic: 'boomerang', n: 'Bánh Răng Hồi Toàn', tagLabel: 'Boomerang bánh răng', dmgSummary: 'Đi 135% · Về 135% + Kéo nhẹ địch', shapeLabel: 'Đường thẳng hai chiều', c: 16, cd: 5.5, d: 1.9, range: 340, pullOnReturn: true, desc: 'Phóng bánh răng thép cắt thẳng lượt đi, kéo nhẹ kẻ địch về phía mình trên lượt về.' },
      { mechanic: 'wall_barrier', n: 'Khiên Cơ Giới', tagLabel: 'Tường thép chắn đạn', dmgSummary: 'Chặn 100% đạn địch trong 3.5s', shapeLabel: 'Tường ngang chắn đạn', c: 24, cd: 11.0, d: 0.9, range: 220, wallWidth: 210, wallDur: 3.5, desc: 'Bung lá chắn thép chữ nhật chặn đứng hoàn toàn đạn tầm xa của địch trong 3.5s.' },
      { mechanic: 'multi_wave_or_execute', n: 'Thiên Cơ Đại Khôi Lỗi — Tự Bạo', tagLabel: 'Tuyệt Kỹ · Đại Rối nổ', dmgSummary: '340% Công · Choáng 1.4s', shapeLabel: 'Hành lang húc nổ', c: 48, cd: 21.0, d: 3.4, s: 2.2, waveCount: 3, waveSpan: 240, waveRadius: 150, range: 360, desc: 'Thả Khôi Lỗi Khổng Lồ lao thẳng húc văng mọi địch trên đường rồi kích nổ choáng diện rộng.' },
    ],
    passives: [
      { n: 'Cơ Quan Tinh Xảo', desc: '+17 Công Vật Lý, +17 Nội Công & +14 Phòng Thủ', bonuses: { atk: 17, skillAtk: 17, def: 14 } },
      { n: 'Bánh Răng Linh Động', desc: '+15 Tốc Độ & +140 Sinh Lực', bonuses: { spd: 15, hp: 140 } },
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
      { mechanic: 'summon_or_trap', n: 'Gọi Chiến Lang Săn Mồi', tagLabel: 'Triệu hồi Chiến Lang', dmgSummary: 'Tồn tại 10s · Cắn 75% Công & Đánh dấu Con Mồi', shapeLabel: 'Triệu hồi tầm xa', c: 22, cd: 10.0, d: 1.2, range: 340, summonType: 'beast_tiger', summonName: 'Chiến Lang Săn Mồi', summonDur: 10.0, summonPower: 1.25, desc: 'Thả Chiến Lang lao thẳng cắn xé mục tiêu, tồn tại 10s tự săn đuổi và đánh dấu Con Mồi.' },
      { mechanic: 'volley_fan', n: 'Liệp Thú Liên Tiễn', tagLabel: 'Bắn chùm 3 mũi tên', dmgSummary: '3 mũi × 115% Công · +35% lên Con Mồi', shapeLabel: 'Hình quạt hẹp tầm xa', c: 15, cd: 4.5, d: 2.1, fanCount: 3, coneDeg: 40, range: 390, armorPenBonus: 0.20, desc: 'Bắn 3 mũi tên săn xuyên giáp; mục tiêu bị đánh dấu Con Mồi chịu thêm +35% sát thương.' },
      { mechanic: 'line_pierce', n: 'Ưng Nhãn Hợp Kích', tagLabel: 'Linh Ưng lao bổ thẳng', dmgSummary: '185% Công · Giảm 30% giáp 4s', shapeLabel: 'Đường thẳng tầm xa', c: 18, cd: 6.5, d: 1.85, range: 450, width: 65, armorBreakDur: 4.0, desc: 'Thả Linh Ưng bổ thẳng dọc đường chuột gây 185% Công, mở tầm nhìn & giảm 30% giáp.' },
      { mechanic: 'aa_steroid', n: 'Thú Vương Gầm Rống', tagLabel: 'Cường hóa Chủ & Thú', dmgSummary: '+45% Tốc đánh · +25% Tốc chạy · +18% Hút máu', shapeLabel: 'Bản thân & Linh Thú', c: 24, cd: 10.0, d: 1.3, range: 160, steroidDur: 5.0, atkSpdBonus: 0.45, lifesteal: 0.18, desc: 'Trong 5s cả bản thân và Chiến Lang tăng +45% tốc đánh, +25% tốc chạy và hút 18% máu.' },
      { mechanic: 'summon_or_trap', n: 'Bẫy Lưới Săn Thú', tagLabel: 'Bẫy lưới trói chân', dmgSummary: '135% Công · Trói cứng 1.6s', shapeLabel: 'Đặt bẫy tại điểm chuột', c: 20, cd: 8.5, d: 1.35, s: 2.2, range: 330, trapRadius: 85, trapDur: 14, desc: 'Ném lưới săn tại vị trí chuột trói cứng kẻ địch giẫm vào trong 1.6s.' },
      { mechanic: 'beam_channel', n: 'Bách Thú Bôn Đằng', tagLabel: 'Tuyệt Kỹ · Đàn thú xung phong', dmgSummary: '360% Công · Hất văng toàn bộ địch', shapeLabel: 'Hàng ngang rộng siêu xa', c: 48, cd: 20.0, d: 3.6, beamDur: 1.3, range: 480, width: 180, knockback: 110, desc: 'Triệu hồi đàn linh thú chạy ào ạt thành hàng ngang càn quét hướng chuột & hất văng kẻ địch.' },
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
    c: '#ff80ab', d: 'Đánh xa bằng sóng đàn hồi máu đòn 3, sóng âm hình quạt, Mê Hoặc kiểu Veera/Ahri, nốt nhạc nảy & đại sóng tiên nhạc', rng: 1, basicRange: 365,
    baseStats: { baseHP: 162, baseMP: 140, baseAtk: 17, baseSkillAtk: 20, baseDef: 8, critRate: 10, critDmg: 162, moveSpeed: 166, attackSpeed: 1.12, armorPen: 0.12, lifeSteal: 0.03, dmgReduction: 0.06, attackRange: 365 },
    statGrowth: { hp: 22, mp: 19, atk: 3.4, skillAtk: 3.8, def: 1.15 },
    statRatings: { dmg: 73, surv: 80, cc: 87, mob: 60 },
    visualSignature: { motion: 'zither_strum', coreColor: '#ffe082', rimColor: '#f06292', particleColor: '#ff80ab', particleShape: 'note', audioStyle: 'music', glyph: '音' },
    skills: [
      { mechanic: 'aa_steroid', n: 'Tỳ Bà Liên Âm', tagLabel: 'Cường hóa bắn nốt nhạc', dmgSummary: '+35% Tốc đánh · Đòn 3 hồi 60% Công HP', shapeLabel: 'Cường hóa tầm xa', c: 18, cd: 7.0, d: 1.3, range: 390, steroidDur: 5.0, atkSpdBonus: 0.35, bonusDmgMult: 0.25, thirdHitEffect: 'heal_ally', desc: 'Trong 5s tăng +35% tốc đánh; đòn đánh bắn sóng âm xuyên nhẹ, cứ đòn thứ 3 hồi máu đồng minh.' },
      { mechanic: 'cone_slash', n: 'Thập Diện Mai Phục', tagLabel: 'Sóng âm hình quạt', dmgSummary: '155% Công làm chậm · +25% Tốc chạy đội', shapeLabel: 'Hình quạt 110°', c: 16, cd: 5.5, d: 1.55, s: 2.0, range: 320, aoeRadius: 320, coneDeg: 110, desc: 'Gảy luồng sóng nhạc rộng 110° làm chậm địch 35% và tăng +25% tốc chạy cho đồng đội.' },
      { mechanic: 'line_pierce', n: 'Mê Tâm Khúc', tagLabel: 'Mê Hoặc đường thẳng', dmgSummary: '145% Công · Mê Hoặc 1.5s', shapeLabel: 'Đường thẳng tầm xa', c: 22, cd: 9.0, d: 1.45, range: 380, width: 55, charmDur: 1.5, desc: 'Phóng nốt nhạc hồng tím bay thẳng gây 145% Công và Mê Hoặc ép địch tự bước về phía mình.' },
      { mechanic: 'chain_bounce', n: 'Thanh Âm Cộng Hưởng', tagLabel: 'Nốt nhạc nảy chuỗi', dmgSummary: '120% Công địch · Hồi 110% Công đội', shapeLabel: 'Nảy chuỗi 4 mục tiêu', c: 22, cd: 7.5, d: 1.45, chainCount: 4, range: 380, healAlliesPct: 0.14, desc: 'Nốt nhạc nảy qua 4 mục tiêu vừa gây sát thương lên địch vừa hồi phục sinh lực cho đồng minh.' },
      { mechanic: 'tether_link', n: 'Kim Qua Thiết Mã', tagLabel: 'Dây hòa âm tăng công', dmgSummary: '+35% Tốc đánh · +20% Sát thương 5s', shapeLabel: 'Dây nối toàn đội', c: 26, cd: 11.0, d: 1.0, range: 360, tetherDur: 5.0, partyBuffPct: 0.22, desc: 'Nối dây nhạc vàng tới đồng đội quanh mình 5s tăng +35% tốc đánh và +20% sát thương.' },
      { mechanic: 'beam_channel', n: 'Cửu Tiêu Tiên Nhạc', tagLabel: 'Tuyệt Kỹ · Đại sóng âm', dmgSummary: '310% Công đẩy lùi · Hồi 220% Công đội', shapeLabel: 'Luồng sóng rộng tầm xa', c: 48, cd: 20.0, d: 3.1, beamDur: 1.3, range: 440, width: 190, knockback: 90, healAlliesPct: 0.26, desc: 'Gảy đàn tung 3 đợt sóng nhạc khổng lồ quét thẳng đẩy lùi địch và hồi máu lớn cho đồng đội.' },
    ],
    passives: [
      { n: 'Ngũ Âm Cộng Hưởng', desc: '+20 Nội Công & +65 Nội Năng', bonuses: { skillAtk: 20, mp: 65 } },
      { n: 'Cầm Tâm Tự Tại', desc: '+18 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 18, crit: 6 } },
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
      { mechanic: 'hook_pull', n: 'Quỷ Trảo Câu Hồn', tagLabel: 'Móc kéo linh hồn', dmgSummary: '145% Công · Kéo giật địch về gần', shapeLabel: 'Đường thẳng tầm xa', c: 18, cd: 8.0, d: 1.45, range: 360, width: 50, desc: 'Phóng bàn tay quỷ khí kéo giật kẻ địch đầu tiên về gần trước mặt & gây 145% Công.' },
      { mechanic: 'shield_taunt_reflect', n: 'Bách Quỷ Nhiễu Thân', tagLabel: '3 Oan hồn xoay hút máu', dmgSummary: '85% Công/vòng · Hút 40% máu trong 4.5s', shapeLabel: 'Xoay quanh thân', c: 22, cd: 7.5, d: 1.8, range: 165, aoeRadius: 165, shieldPct: 0.16, shieldDur: 4.5, orbitCount: 3, lifesteal: 0.40, desc: 'Triệu hồi 3 oan hồn bay xoay quanh thân 4.5s liên tục chạm địch và hút 40% sát thương thành máu.' },
      { mechanic: 'cone_slash', n: 'Âm Phong Xuyên Cốt', tagLabel: 'Âm phong Hoảng Sợ', dmgSummary: '160% Công · Hoảng Sợ 1.2s', shapeLabel: 'Hình quạt 100°', c: 22, cd: 8.5, d: 1.6, range: 260, aoeRadius: 260, coneDeg: 100, fearDur: 1.2, desc: 'Thổi luồng âm phong đen-tím hình quạt gây 160% Công khiến địch Hoảng Sợ bỏ chạy loạn hướng.' },
      { mechanic: 'tether_link', n: 'Quỷ Khí Dây Hút Hồn', tagLabel: 'Dây rút máu bền bỉ', dmgSummary: 'Hút 75% Công/s · Giảm 25% ST từ mục tiêu', shapeLabel: 'Dây xích hồn', c: 24, cd: 9.0, d: 1.9, range: 330, tetherEnemy: true, tetherDur: 3.5, lifesteal: 0.65, desc: 'Nối xích hồn vào 1 địch trong 3.5s liên tục rút sinh lực và giảm sát thương nhận từ mục tiêu đó.' },
      { mechanic: 'stealth_empower', n: 'U Minh Độn Ảnh', tagLabel: 'Hóa sương miễn sát thương', dmgSummary: 'Miễn 100% ST 1.4s · Trồi lên 140% Công', shapeLabel: 'Bản thân · Hóa sương', c: 26, cd: 11.0, d: 1.4, range: 150, stealthDur: 1.4, empowerMult: 1.6, phaseInvuln: true, desc: 'Biến thành bóng khói đen trượt nhanh 1.4s miễn toàn bộ sát thương & đi xuyên qua kẻ địch.' },
      { mechanic: 'ground_zone', n: 'Hoàng Tuyền Khai Môn', tagLabel: 'Tuyệt Kỹ · Quỷ Môn câm lặng', dmgSummary: '330% Công · Hút nhẹ & Câm Lặng 1.8s', shapeLabel: 'Vùng Quỷ Môn thả chọn', c: 50, cd: 21.0, d: 3.3, dotDur: 3.5, pullDir: 'in', silenceDur: 1.8, range: 340, aoeRadius: 210, desc: 'Mở địa ngục môn tại vị trí chuột 3.5s: kéo nhẹ địch về tâm, gây 330% Công & Câm Lặng 1.8s.' },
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
      { mechanic: 'cone_slash', n: 'Hoàng Kim Long Trảo', tagLabel: 'Quét quạt 3 nhịp', dmgSummary: '3×70% Công · Phá giáp cận chiến', shapeLabel: 'Hình quạt 135°', c: 14, cd: 3.4, d: 2.1, multiHit: 3, range: 175, aoeRadius: 175, coneDeg: 135, armorBreakDur: 3.5, desc: 'Vung song trảo Chân Long quét quạt 3 nhịp liên tiếp xé nát giáp phòng ngự phía trước.' },
      { mechanic: 'blink_backstab', n: 'Du Long Đằng Vân', tagLabel: 'Lướt chém hất tung', dmgSummary: '170% Công · Hất tung địch trên đường', shapeLabel: 'Lướt đường thẳng', c: 18, cd: 6.5, d: 1.7, s: 1.5, range: 250, dashDist: 250, knockback: 60, desc: 'Hóa rồng vàng lướt mạnh xuyên qua kẻ địch, hất tung và mở giao tranh cực nhanh.' },
      { mechanic: 'aa_steroid', n: 'Long Huyết Sôi Trào', tagLabel: 'Cường hóa đòn hồi máu', dmgSummary: '+40% Tốc đánh · Hút 25% máu · Đòn 3 choáng', shapeLabel: 'Bản thân · Cường hóa', c: 20, cd: 8.5, d: 1.5, range: 160, steroidDur: 5.0, atkSpdBonus: 0.40, bonusDmgMult: 0.35, lifesteal: 0.25, thirdHitEffect: 'stun', desc: 'Bùng phát long huyết 5s tăng tốc đánh, hồi máu theo đòn và đòn thứ 3 làm choáng.' },
      { mechanic: 'shield_taunt_reflect', n: 'Long Lân Hộ Thể', tagLabel: 'Đỡ đòn giảm thương', dmgSummary: 'Khiên 20% HP · Phản 30% long diễm', shapeLabel: 'Vảy rồng hộ thân', c: 24, cd: 10.5, d: 1.2, range: 155, shieldPct: 0.20, shieldDur: 4.5, reflectPct: 0.30, fullGuard: true, desc: 'Kết vảy rồng hoàng kim giảm thương, chặn 20% HP tối đa & phản long diễm lên kẻ đánh.' },
      { mechanic: 'boomerang', n: 'Long Viêm Hồi Toàn Luân', tagLabel: 'Boomerang long ấn', dmgSummary: 'Đi 135% · Về 165% Công xuyên giáp', shapeLabel: 'Đường thẳng hai chiều', c: 18, cd: 6.0, d: 2.1, range: 350, armorBreakDur: 3.5, desc: 'Phóng luân long viêm bay thẳng rồi quay ngược về xé giáp mọi mục tiêu hai lượt.' },
      { mechanic: 'multi_wave_or_execute', n: 'Chân Long Hóa Cuồng', tagLabel: 'Tuyệt Kỹ · Hóa Cuồng', dmgSummary: '370% Công + Cuồng hóa miễn khống 5s', shapeLabel: 'Long uy giáng trần', c: 50, cd: 20.0, d: 3.7, range: 260, aoeRadius: 210, executeMissingPct: 0.14, cleanse: true, desc: 'Hóa thân Chân Long giáng nộ trảm quyết, giải khống chế & khuếch đại sức chiến đấu cận chiến.' },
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
    c: '#4dd0e1', d: 'Kỳ Môn Độn Giáp: ẩn thân cùng đồng đội, phù tiễn nảy chuỗi câm lặng, lướt tăng tốc, bẫy trinh sát & ám sát giải khống', rng: 1, basicRange: 335,
    baseStats: { baseHP: 152, baseMP: 134, baseAtk: 17, baseSkillAtk: 23, baseDef: 8, critRate: 14, critDmg: 178, moveSpeed: 178, attackSpeed: 1.12, armorPen: 0.20, lifeSteal: 0.03, dmgReduction: 0.05, attackRange: 335 },
    statGrowth: { hp: 20, mp: 18, atk: 3.4, skillAtk: 4.3, def: 1.1 },
    statRatings: { dmg: 82, surv: 63, cc: 86, mob: 88 },
    visualSignature: { motion: 'array_seal', coreColor: '#e0f7fa', rimColor: '#00838f', particleColor: '#ffd54f', particleShape: 'bagua_rune', audioStyle: 'array', glyph: '陣' },
    skills: [
      { mechanic: 'stealth_empower', n: 'Độn Giáp Ẩn Hình', tagLabel: 'Ẩn thân cùng đồng đội', dmgSummary: 'Tàng hình 2.8s · +35% Tốc · Đòn kế 195% Công', shapeLabel: 'Bản thân & đồng minh', c: 20, cd: 9.0, d: 1.95, range: 220, stealthDur: 2.8, empowerMult: 1.95, desc: 'Mở màn Kỳ Môn Độn Giáp giúp bản thân & đồng đội gần nhất tàng hình tăng tốc chạy.' },
      { mechanic: 'chain_bounce', n: 'Kỳ Môn Phù Tiễn', tagLabel: 'Ám khí nảy Câm Lặng', dmgSummary: '135% Công × 4 địch · Câm Lặng 1.2s', shapeLabel: 'Nảy chuỗi tầm xa', c: 18, cd: 6.5, d: 1.6, chainCount: 4, range: 390, silenceDur: 1.2, desc: 'Phóng phù ấn kỳ môn nảy liên hoàn qua 4 mục tiêu và gây Câm Lặng 1.2s.' },
      { mechanic: 'blink_backstab', n: 'Súc Địa Thành Thốn', tagLabel: 'Lướt tạo vệt tăng tốc', dmgSummary: '150% Công · Mở lối cơ động', shapeLabel: 'Lướt dịch chuyển', c: 18, cd: 6.5, d: 1.5, range: 270, dashDist: 270, blinkBehind: true, desc: 'Dịch chuyển tức thời qua trận pháp không gian để tập kích hoặc cứu đồng đội.' },
      { mechanic: 'summon_or_trap', n: 'Bẫy Thiên Cơ Trinh Sát', tagLabel: 'Bẫy lộ tầm & giảm giáp', dmgSummary: '165% Công · Phá 35% giáp 4s', shapeLabel: 'Đặt bẫy tại điểm chuột', c: 18, cd: 7.5, d: 1.65, s: 2.0, range: 360, trapRadius: 95, trapDur: 18, armorBreakDur: 4.0, desc: 'Đặt trận nhãn ẩn làm lộ tung tích kẻ địch đi qua và giảm 35% giáp phòng ngự.' },
      { mechanic: 'tether_link', n: 'Dây Kỳ Môn Hoán Chuyển', tagLabel: 'Dây nối hỗ trợ / kéo', dmgSummary: 'Cấp Khiên 18% HP · +20% Công đội', shapeLabel: 'Dây nối tầm xa', c: 22, cd: 9.5, d: 1.2, range: 380, tetherDur: 4.5, grantShieldPct: 0.18, partyBuffPct: 0.20, desc: 'Kết nối sợi dây kỳ môn hộ thuẫn giúp đồng đội thoát hiểm hoặc tăng sức tấn công.' },
      { mechanic: 'untargetable_slash', n: 'Tru Tiên Độn Ảnh Trận', tagLabel: 'Tuyệt Kỹ · Ám sát & Giải khống', dmgSummary: '380% Công miễn chọn · Giải khống toàn đội', shapeLabel: 'Cắt 5 đạo phù quang', c: 48, cd: 19.5, d: 3.8, range: 250, aoeRadius: 250, cleanse: true, desc: 'Hóa độn ảnh miễn chọn mục tiêu cắt 5 đạo phù quang xuyên địch đồng thời giải khống cho đồng đội.' },
    ],
    passives: [
      { n: 'Thiên Cơ Thần Toán', desc: '+20 Nội Công & +9% Bạo Kích', bonuses: { skillAtk: 20, crit: 9 } },
      { n: 'Độn Giáp Hộ Thân', desc: '+22 Tốc Độ & +55 Nội Năng', bonuses: { spd: 22, mp: 55 } },
    ],
  }),

  // ===== 20. CỔ THƯ VIỆN (NHO TU) — [Pháp Sư + Support] =====
  buildFaction({
    id: 'cothuvien', n: 'Cổ Thư Viện (Nho Tu)', element: 'Văn Khí', roleTag: 'Pháp Sư + Support', mobaClass: 'Pháp Sư + Support', archetype: 'mage_support',
    sprite: 'hero_thanh_van', weaponSprite: 'weapon_cothuvien',
    c: '#ffe082', d: 'Viết chữ thành tường chặn đạn kiểu Dirak, bút mực boomerang, bắn 4 chữ mực, khóa chữ Định & đại bút quét thẳng', rng: 1, basicRange: 355,
    baseStats: { baseHP: 164, baseMP: 142, baseAtk: 12, baseSkillAtk: 24, baseDef: 9, critRate: 11, critDmg: 170, moveSpeed: 156, attackSpeed: 1.00, armorPen: 0.16, lifeSteal: 0.02, dmgReduction: 0.08, attackRange: 355 },
    statGrowth: { hp: 22, mp: 19, atk: 2.6, skillAtk: 4.4, def: 1.25 },
    statRatings: { dmg: 83, surv: 75, cc: 92, mob: 47 },
    visualSignature: { motion: 'brush_stroke', coreColor: '#fffde7', rimColor: '#f57f17', particleColor: '#ffe082', particleShape: 'calligraphy', audioStyle: 'brush', glyph: '道' },
    skills: [
      { mechanic: 'boomerang', n: 'Nhất Bút Khai Thiên', tagLabel: 'Bút mực Boomerang', dmgSummary: 'Đi 140% · Về 150% Công · Giảm 25% giáp', shapeLabel: 'Đường thẳng hai chiều', c: 14, cd: 4.0, d: 2.0, range: 370, armorBreakDur: 3.5, desc: 'Vẽ một nét mực xanh đen lớn bay thẳng ra 140% Công, quay ngược về 150% Công & phá giáp.' },
      { mechanic: 'wall_barrier', n: 'Ngôn Xuất Pháp Tùy — Bích', tagLabel: 'Tường thư pháp (Dirak)', dmgSummary: 'Chặn 100% đạn · Đẩy lùi địch lao qua', shapeLabel: 'Tường ngang chắn đạn', c: 24, cd: 10.0, d: 1.1, range: 320, wallWidth: 230, wallDur: 4.0, knockback: 90, desc: 'Viết bức bình phong thư pháp chắn ngang 4s chặn hoàn toàn đạn địch và đẩy lùi kẻ cố vượt qua.' },
      { mechanic: 'volley_fan', n: 'Mặc Vũ Liên Tự', tagLabel: 'Bắn chùm 4 chữ mực', dmgSummary: '4 chữ × 110% Công · Làm chậm 35%', shapeLabel: 'Hình quạt 50° tầm xa', c: 18, cd: 5.5, d: 2.1, s: 2.0, fanCount: 4, coneDeg: 50, range: 380, desc: 'Phóng 4 chữ mực rẽ quạt 50°, trúng đích để lại vết mực làm chậm kẻ địch 35%.' },
      { mechanic: 'line_pierce', n: 'Vạn Tự Định Thân', tagLabel: 'Khóa chữ Định thẳng', dmgSummary: '165% Công · Choáng định thân 1.5s', shapeLabel: 'Đường thẳng tầm xa', c: 22, cd: 8.0, d: 1.65, s: 2.4, range: 390, width: 55, desc: 'Phóng luồng văn tự vàng khóa choáng mục tiêu trúng đòn 1.5s & gây 165% Công.' },
      { mechanic: 'tether_link', n: 'Hạo Nhiên Chính Khí', tagLabel: 'Chính khí buff đội', dmgSummary: 'Khiên 22% HP · +22% Công · Giải chậm', shapeLabel: 'Hào quang đồng đội', c: 26, cd: 11.0, d: 1.0, range: 280, tetherDur: 5.0, grantShieldPct: 0.22, partyBuffPct: 0.22, cleanse: true, desc: 'Ban Hạo Nhiên Khí cho bản thân & đồng đội 5s cấp Khiên lớn, tăng +22% Công & giải làm chậm.' },
      { mechanic: 'beam_channel', n: 'Thiên Hạ Văn Tâm', tagLabel: 'Tuyệt Kỹ · Đại bút quét thẳng', dmgSummary: 'Địch 350% Công · Đội hồi 160% Công HP', shapeLabel: 'Đường bút rộng siêu xa', c: 48, cd: 20.0, d: 3.5, beamDur: 1.25, range: 480, width: 150, healAlliesPct: 0.22, desc: 'Triệu hồi đại bút viết thẳng đường chữ vàng khổng lồ công kích địch & hồi máu đồng đội.' },
    ],
    passives: [
      { n: 'Hạo Nhiên Văn Khí', desc: '+23 Nội Công & +60 Nội Năng', bonuses: { skillAtk: 23, mp: 60 } },
      { n: 'Quân Tử Bất Khuất', desc: '+140 Sinh Lực & +12 Phòng Thủ', bonuses: { hp: 140, def: 12 } },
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
      { mechanic: 'volley_fan', n: 'Hỗn Nguyên Tán Xạ', tagLabel: 'Bắn chùm đẩy lùi', dmgSummary: '5 cầu × 105% Công · Đẩy lùi địch gần', shapeLabel: 'Hình quạt 65° tầm xa', c: 16, cd: 4.8, d: 2.0, fanCount: 5, coneDeg: 65, range: 350, knockback: 75, desc: 'Bắn 5 cầu hỗn nguyên rẽ quạt đẩy lùi kẻ địch tiến lại gần.' },
      { mechanic: 'moving_barrage', n: 'Hỗn Độn Chiến Thuẫn', tagLabel: 'Bật khiên vừa đi vừa bắn', dmgSummary: 'Khiên 22% HP · Liên xạ 6 phát hướng chuột', shapeLabel: 'Khiên + Liên xạ di động', c: 22, cd: 8.5, d: 2.2, range: 360, barrageDur: 2.4, barrageShots: 6, grantShieldPct: 0.22, desc: 'Bật khiên hỗn nguyên phía trước bảo vệ bản thân đồng thời liên xạ 6 phát năng lượng.' },
      { mechanic: 'wall_barrier', n: 'Hư Không Bích Lũy', tagLabel: 'Lô cốt tường chắn đạn', dmgSummary: 'Chặn 100% đạn địch trong 4s', shapeLabel: 'Tường ngang chắn đạn', c: 24, cd: 11.0, d: 1.0, range: 260, wallWidth: 225, wallDur: 4.0, desc: 'Dựng bức tường lô cốt hư không chắn đứng hoàn toàn hỏa lực địch trong 4s.' },
      { mechanic: 'line_pierce', n: 'Hắc Quang Phá Giáp', tagLabel: 'Bắn xuyên giáp làm chậm', dmgSummary: '215% Công · Xuyên 35% giáp · Làm chậm', shapeLabel: 'Đường thẳng tầm xa', c: 18, cd: 6.5, d: 2.15, s: 2.2, range: 460, width: 52, armorPenBonus: 0.35, armorBreakDur: 4.0, desc: 'Bắn tia hắc quang xuyên thấu 35% giáp và làm chậm nặng mọi địch trên đường thẳng.' },
      { mechanic: 'aa_steroid', n: 'Hỗn Nguyên Thể Pháo', tagLabel: 'Đòn bắn cộng % HP tối đa', dmgSummary: '+35% Tốc đánh · Mỗi phát +6% HP tối đa', shapeLabel: 'Cường hóa đánh thường', c: 22, cd: 9.0, d: 1.5, range: 380, steroidDur: 5.0, atkSpdBonus: 0.35, rangeBonus: 55, maxHpOnHitPct: 0.06, desc: 'Trong 5s cường hóa mỗi phát bắn cộng thêm sát thương bằng 6% HP tối đa của bản thân.' },
      { mechanic: 'beam_channel', n: 'Khai Thiên Hỗn Độn Pháo', tagLabel: 'Tuyệt Kỹ · Đại Pháo đẩy văng', dmgSummary: '360% Công · Đẩy văng cả đội hình địch', shapeLabel: 'Đại pháo rộng siêu xa', c: 52, cd: 21.0, d: 3.6, beamDur: 1.35, range: 520, width: 165, knockback: 130, desc: 'Khai hỏa đại pháo hỗn nguyên càn quét đường thẳng siêu rộng đẩy văng toàn bộ đội hình địch.' },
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
    c: '#26c6da', d: 'Đan Võ hộ đội: quét đan hỏa tạo giáp đồng đội, cắm Đan Lô buff công, kéo bảo kê, dây gánh sát thương & tường bảo vệ phản đòn', rng: 0, basicRange: 210, basicAimType: 'cone',
    baseStats: { baseHP: 204, baseMP: 132, baseAtk: 18, baseSkillAtk: 19, baseDef: 13, critRate: 8, critDmg: 158, moveSpeed: 160, attackSpeed: 1.04, armorPen: 0.12, lifeSteal: 0.06, dmgReduction: 0.12, attackRange: 210 },
    statGrowth: { hp: 29, mp: 17, atk: 3.6, skillAtk: 3.7, def: 1.7 },
    statRatings: { dmg: 71, surv: 94, cc: 79, mob: 53 },
    visualSignature: { motion: 'alchemy_flame', coreColor: '#ffab40', rimColor: '#00acc1', particleColor: '#69f0ae', particleShape: 'pill_fire', audioStyle: 'alchemy', glyph: '丹' },
    skills: [
      { mechanic: 'cone_slash', n: 'Thanh Liên Đan Hỏa Trảm', tagLabel: 'Quét đan hỏa tạo giáp', dmgSummary: '155% Công · Tạo Khiên 16% HP khi trúng', shapeLabel: 'Hình quạt 125°', c: 14, cd: 4.0, d: 1.55, range: 195, aoeRadius: 195, coneDeg: 125, grantShieldPct: 0.16, desc: 'Vung đan hỏa quét cung 125° gây 155% Công đồng thời tạo lớp khiên bảo vệ bản thân & đồng đội.' },
      { mechanic: 'summon_or_trap', n: 'Luyện Đan Hỏa Lô', tagLabel: 'Cắm Đan Lô tăng công đội', dmgSummary: 'Tồn tại 9s · Hồi máu & tăng sức công quanh Lô', shapeLabel: 'Đặt Đan Lô tầm trung', c: 24, cd: 12.0, d: 1.1, range: 300, aoeRadius: 200, summonType: 'pagoda', summonName: 'Dược Vương Đan Lô', summonDur: 9.0, summonPower: 0.95, desc: 'Cắm Dược Vương Đan Lô trên chiến trường 9s liên tục hồi sinh lực & bắn tia đan hỏa hỗ trợ.' },
      { mechanic: 'hook_pull', n: 'Dược Đằng Bảo Kê', tagLabel: 'Lao kéo / Đẩy bảo kê', dmgSummary: '140% Công · Đẩy lùi địch sát đồng đội', shapeLabel: 'Đường thẳng bảo kê', c: 18, cd: 7.5, d: 1.4, range: 310, dualPushIfClose: true, desc: 'Bắn dây dược đằng kéo địch từ xa hoặc đẩy văng kẻ địch đang áp sát bảo kê đồng minh.' },
      { mechanic: 'tether_link', n: 'Đan Tâm Đồng Mệnh', tagLabel: 'Dây nối gánh 30% ST hộ đội', dmgSummary: 'Khiên 24% HP · Hồi 20% HP & +20% Công', shapeLabel: 'Dây nối đồng đội', c: 24, cd: 10.5, d: 1.0, range: 360, tetherDur: 5.5, grantShieldPct: 0.24, selfHealPct: 0.20, partyBuffPct: 0.20, desc: 'Nối dây đan tâm gánh 30% sát thương hộ đồng đội, cấp Khiên lớn và hồi phục sinh lực.' },
      { mechanic: 'line_pierce', n: 'Chưởng Đan Phá Giáp', tagLabel: 'Chấn động phá giáp', dmgSummary: '190% Công · Phá 35% giáp 4s', shapeLabel: 'Đường thẳng tầm xa', c: 20, cd: 6.5, d: 1.9, range: 380, width: 64, armorBreakDur: 4.0, armorPenBonus: 0.25, desc: 'Đẩy luồng đan hỏa xuyên thẳng làm nứt 35% giáp phòng ngự mọi kẻ địch trên đường.' },
      { mechanic: 'wall_barrier', n: 'Cửu Chuyển Hộ Đội Bích', tagLabel: 'Tuyệt Kỹ · Tường hộ đội & Phản đòn', dmgSummary: 'Chặn & phản 100% đạn 4.5s · Hồi 28% HP đội', shapeLabel: 'Tường đại trận hộ đội', c: 48, cd: 20.0, d: 2.4, range: 260, wallWidth: 250, wallDur: 4.5, reflectBullets: true, selfHealPct: 0.28, desc: 'Dựng tường đan hỏa hộ đội phản ngược toàn bộ đạn địch trong 4.5s và đại hồi phục sinh lực.' },
    ],
    passives: [
      { n: 'Dược Vương Thánh Thể', desc: '+200 Sinh Lực & +65 Nội Năng', bonuses: { hp: 200, mp: 65 } },
      { n: 'Đan Hỏa Luyện Tâm', desc: '+18 Công & +15 Phòng Thủ', bonuses: { atk: 18, def: 15 } },
    ],
  }),
];

export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));

export function getFactionByIndex(idx = 0) {
  return FACTIONS[idx] || FACTIONS[0];
}
