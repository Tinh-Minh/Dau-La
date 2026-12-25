// 23 Unique Cultivation Factions (v2.10.0 — Zero-Clone Stats, Roles, Mechanics & 184 Unique Icons)
// Each Faction has:
// - Distinct Role Tag (`roleTag`), Base Stats (`baseStats`), Growth (`statGrowth`) & 4-Bar Ratings (`statRatings`)
// - Unique 6 Active Skills + 2 Passive Skills with 184 unique `skills/sk_<id>_1..6` & `p1..p2` icons
// - Strict Dash Cap: ONLY 7/23 agile/assassin factions have dash/blink (on varied slots); 16/23 have ZERO dash!
// - 12 Real Combat Mechanics wired directly into `js/systems/combat.js`

function makeSkill(factionId, slotIdx, cfg) {
  const role = cfg.role || cfg.mechanic || 'single_burst';
  const mechanic = cfg.mechanic || role;
  const isUltimate = !!(cfg.ultimate || slotIdx === 5);
  return {
    id: `${factionId}_s${slotIdx + 1}`,
    factionId,
    slotIdx,
    slotRole: isUltimate ? 'ultimate' : role,
    mechanic,
    kind: 'active',
    icon: cfg.icon || `skills/sk_${factionId}_${slotIdx + 1}`,
    n: cfg.n,
    c: cfg.c,
    cd: cfg.cd,
    t: cfg.t || 'aoe',
    r: cfg.r || cfg.aoeRadius || 150,
    d: cfg.d ?? 2.0,
    s: cfg.s || 0,
    range: cfg.range || 320,
    aimType: cfg.aimType || 'circle',
    width: cfg.width || 40,
    aoeRadius: cfg.aoeRadius || cfg.r || 140,
    rangeLabel: cfg.rangeLabel || `Tầm ${cfg.range || 320}px`,
    ultimate: isUltimate,
    lifesteal: cfg.lifesteal || 0,
    selfHealPct: cfg.selfHealPct || 0,
    fullGuard: !!cfg.fullGuard,
    dotDmg: cfg.dotDmg || 0,
    dotDur: cfg.dotDur || 0,
    knockback: cfg.knockback || 0,
    pullDir: cfg.pullDir || null,
    dashDist: cfg.dashDist || 0,
    blinkBackstab: !!cfg.blinkBackstab,
    fanCount: cfg.fanCount || 5,
    chainCount: cfg.chainCount || 0,
    shieldPct: cfg.shieldPct || 0,
    shieldDur: cfg.shieldDur || 0,
    reflectPct: cfg.reflectPct || 0,
    tauntRadius: cfg.tauntRadius || 0,
    cleanse: !!cfg.cleanse,
    partyBuffPct: cfg.partyBuffPct || 0,
    stackTag: cfg.stackTag || null,
    stackApply: cfg.stackApply || 0,
    stackDetonate: !!cfg.stackDetonate,
    summonType: cfg.summonType || null,
    summonName: cfg.summonName || null,
    summonDur: cfg.summonDur || 0,
    summonPower: cfg.summonPower || 0,
    trapDur: cfg.trapDur || 0,
    trapRadius: cfg.trapRadius || 0,
    armorBreakDur: cfg.armorBreakDur || 0,
    armorPenBonus: cfg.armorPenBonus || 0,
    critBonus: cfg.critBonus || 0,
    hpSacrificePct: cfg.hpSacrificePct || 0,
    desc: cfg.desc || '',
    branches: cfg.branches || [
      { id: 'pwr', name: `${cfg.n} · Cường Hóa`, desc: 'Sát thương +35%', dMult: 1.35 },
      { id: 'ctl', name: `${cfg.n} · Khống Chế`, desc: 'Phạm vi +30%, làm chậm 3s', rMult: 1.3, slow: 3, dMult: 1.1 },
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
    basicRangeLabel: def.basicRangeLabel || `Tầm ${def.basicRange || 220}px`,
    baseStats: def.baseStats,
    statGrowth: def.statGrowth,
    statRatings: def.statRatings,
    visualSignature: def.visualSignature,
    sk: activeSkills,
    passives,
  };
}

export const FACTIONS = [
  // ===== 0. LAM NGÂN THẢO — Khống chế / Hồi phục (ZERO dash) =====
  buildFaction({
    id: 'lamnganthao', n: 'Lam Ngân Thảo', element: 'Mộc', roleTag: 'Khống chế / Hồi phục', archetype: 'controller',
    sprite: 'hero_lamnganthao', weaponSprite: 'wpn_lam_ngan',
    c: '#69f0ae', d: 'Khống chế dây leo, đặt bẫy gai trói chân & hồi sinh lực bền bỉ', rng: 0, basicRange: 215,
    baseStats: { baseHP: 182, baseMP: 112, baseAtk: 13, baseSkillAtk: 18, baseDef: 9, critRate: 6, critDmg: 150, moveSpeed: 156, attackSpeed: 1.0, armorPen: 0.05, lifeSteal: 0.06, dmgReduction: 0.06, attackRange: 215 },
    statGrowth: { hp: 25, mp: 15, atk: 3.1, skillAtk: 3.7, def: 1.3 },
    statRatings: { dmg: 64, surv: 84, cc: 95, mob: 46 },
    visualSignature: { motion: 'whip_lash', coreColor: '#b9f6ca', rimColor: '#00c853', particleColor: '#69f0ae', particleShape: 'leaf', audioStyle: 'nature', glyph: '藤' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Lam Ngân Quất Roi', c: 11, cd: 2.6, t: 'bolt', d: 1.95, range: 350, aimType: 'line', width: 38, stackTag: 'vine', stackApply: 1, desc: 'Quất roi dây leo xanh ngọc xuyên thẳng và gieo ấn Hạt Gai.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Triền Nhiễu Bẫy Gai', c: 18, cd: 6.5, t: 'aoe', r: 145, d: 1.65, s: 4.0, range: 360, aimType: 'circle', aoeRadius: 145, trapDur: 12, trapRadius: 120, desc: 'Gieo bẫy dây leo gai xuống đất, kẻ địch dẫm vào lập tức bị trói cứng 4s.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Lam Ngân Độc Hoa Trận', c: 22, cd: 8.5, t: 'aoe', r: 175, d: 1.4, dotDmg: 0.55, dotDur: 5.5, s: 2.5, range: 380, aimType: 'circle', aoeRadius: 175, lifesteal: 0.16, desc: 'Nở rộ vườn Lam Ngân rút máu liên tục 5.5s & hồi phục cho bản thân.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Lam Ngân Quyển Phong', c: 24, cd: 9.0, t: 'aoe', r: 195, d: 2.15, pullDir: 'in', s: 2.5, range: 340, aimType: 'circle', aoeRadius: 195, desc: 'Cuốn dây leo gom toàn bộ kẻ địch vào tâm điểm và bóp nghẹt.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Sinh Mệnh Hồi Phục', c: 28, cd: 12.5, t: 'heal', d: 135, range: 220, aimType: 'self_aoe', aoeRadius: 220, selfHealPct: 0.30, fullGuard: true, cleanse: true, partyBuffPct: 0.15, desc: 'Thanh tẩy suy yếu, hồi sinh lực lớn cho bản thân & tổ đội.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Lam Ngân Hoàng Tuyệt Vực', c: 48, cd: 20.0, t: 'aoe', r: 245, d: 3.35, dotDmg: 0.85, dotDur: 6.0, s: 4.5, range: 520, aimType: 'circle', aoeRadius: 245, lifesteal: 0.24, desc: 'Triệu hồi rừng Lam Ngân Hoàng trói chặt & rút cạn sinh cơ cả vùng.' },
    ],
    passives: [
      { n: 'Sinh Cơ Bất Tuyệt', desc: '+150 Sinh Lực tối đa & +10 Phòng Thủ', bonuses: { hp: 150, def: 10 } },
      { n: 'Mộc Linh Tụ Khí', desc: '+16 Nội Công & +35 Nội Năng', bonuses: { skillAtk: 16, mp: 35 } },
    ],
  }),

  // ===== 1. HẠO THIÊN CHÙY — Cận chiến / Phá Giáp (ZERO dash) =====
  buildFaction({
    id: 'haothienchuy', n: 'Hạo Thiên Chùy', element: 'Lực/Thổ', roleTag: 'Cận chiến / Phá Giáp', archetype: 'bruiser',
    sprite: 'hero_haothienchuy', weaponSprite: 'wpn_hao_thien',
    c: '#cfd8dc', d: 'Cận chiến phá giáp cực mạnh, đập nứt địa chấn & khiên phản chấn', rng: 0, basicRange: 125, basicAimType: 'cone',
    baseStats: { baseHP: 222, baseMP: 78, baseAtk: 24, baseSkillAtk: 17, baseDef: 14, critRate: 8, critDmg: 165, moveSpeed: 148, attackSpeed: 0.88, armorPen: 0.26, lifeSteal: 0.03, dmgReduction: 0.12, attackRange: 125 },
    statGrowth: { hp: 31, mp: 10, atk: 4.5, skillAtk: 3.4, def: 1.9 },
    statRatings: { dmg: 91, surv: 86, cc: 74, mob: 40 },
    visualSignature: { motion: 'hammer_slam', coreColor: '#ffe082', rimColor: '#546e7a', particleColor: '#ffab40', particleShape: 'rock_shard', audioStyle: 'heavy', glyph: '錘' },
    skills: [
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Đại Lực Phá Giáp', c: 12, cd: 3.2, t: 'aoe', r: 168, d: 2.75, range: 168, aimType: 'cone', width: 1.4, armorBreakDur: 5.0, armorPenBonus: 0.25, desc: 'Vung cự chùy đập nát 35% giáp địch trong 5s phía trước.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Địa Chấn Hạo Thiên', c: 20, cd: 7.5, t: 'aoe', r: 175, d: 2.65, s: 3.6, pullDir: 'out', knockback: 95, range: 260, aimType: 'circle', aoeRadius: 175, desc: 'Đập nứt mặt đất hất văng & làm choáng chậm toàn bộ kẻ địch.' },
      { role: 'single_burst', mechanic: 'single_burst', n: 'Hạo Thiên Trọng Kích', c: 18, cd: 5.5, t: 'aoe', r: 105, d: 3.65, range: 175, aimType: 'line', width: 52, armorPenBonus: 0.35, critBonus: 18, desc: 'Dồn toàn lực giáng một búa xuyên giáp chí mạng lên mục tiêu.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Loạn Phi Phong Chùy', c: 28, cd: 9.5, t: 'aoe', r: 205, d: 2.55, dotDmg: 0.9, dotDur: 4.0, range: 205, aimType: 'self_aoe', aoeRadius: 205, desc: 'Xoay chùy liên hoàn tạo địa chấn rung chuyển kéo dài 4s.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Hạo Thiên Bá Thể', c: 30, cd: 14.5, t: 'buff', d: 8.5, range: 150, aimType: 'self_aoe', aoeRadius: 150, shieldPct: 0.34, shieldDur: 7.0, reflectPct: 0.35, fullGuard: true, tauntRadius: 240, desc: 'Dựng khiên 34% HP tối đa, phản 35% sát thương & khiêu khích địch.' },
      { role: 'ultimate', mechanic: 'single_burst', n: 'Đại Tu Di Chùy', c: 52, cd: 22.0, t: 'aoe', r: 240, d: 4.95, s: 3.8, range: 340, aimType: 'circle', aoeRadius: 240, armorBreakDur: 6.0, armorPenBonus: 0.4, desc: 'Huyễn hóa cự chùy hủy thiên diệt địa giáng xuống nghiền nát mọi giáp trụ.' },
    ],
    passives: [
      { n: 'Cự Lực Phá Giáp', desc: '+22 Công Vật Lý & +12 Phòng Thủ', bonuses: { atk: 22, def: 12 } },
      { n: 'Hạo Thiên Cốt Cách', desc: '+210 Sinh Lực tối đa', bonuses: { hp: 210 } },
    ],
  }),

  // ===== 2. HỎA PHƯỢNG HOÀNG — Pháp sư / Thiêu Đốt (HAS DASH #1/7 — Slot 3) =====
  buildFaction({
    id: 'hoaphuonghoang', n: 'Hỏa Phượng Hoàng', element: 'Hỏa', roleTag: 'Pháp sư / Thiêu Đốt', archetype: 'mage_nuker',
    sprite: 'hero_hoaphuonghoang', weaponSprite: 'wpn_phuong_hoang',
    c: '#ff7043', d: 'Tầm xa thiêu đốt rực lửa, kích nổ hỏa ấn & bùng nổ diện rộng', rng: 1, basicRange: 365,
    baseStats: { baseHP: 138, baseMP: 125, baseAtk: 13, baseSkillAtk: 26, baseDef: 6, critRate: 13, critDmg: 178, moveSpeed: 168, attackSpeed: 1.05, armorPen: 0.16, lifeSteal: 0.02, dmgReduction: 0.02, attackRange: 365 },
    statGrowth: { hp: 18, mp: 16, atk: 2.8, skillAtk: 4.8, def: 0.85 },
    statRatings: { dmg: 96, surv: 52, cc: 54, mob: 76 },
    visualSignature: { motion: 'wing_cast', coreColor: '#fff176', rimColor: '#ff3d00', particleColor: '#ff7043', particleShape: 'feather', audioStyle: 'fire', glyph: '鳳' },
    skills: [
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Phượng Hỏa Cầu', c: 12, cd: 2.4, t: 'bolt', d: 2.55, range: 580, aimType: 'line', width: 34, stackTag: 'burn', stackApply: 2, desc: 'Bắn cầu lửa phượng hoàng gắn 2 tầng Cháy Bỏng lên kẻ địch.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Hỏa Ngục Phượng Vực', c: 22, cd: 8.0, t: 'aoe', r: 175, d: 2.1, dotDmg: 1.05, dotDur: 5.5, s: 2.0, range: 440, aimType: 'circle', aoeRadius: 175, stackTag: 'burn', stackApply: 1, desc: 'Tạo biển lửa kéo dài 5.5s thiêu đốt dữ dội mọi kẻ địch bước vào.' },
      { role: 'dash_strike', mechanic: 'dash_strike', n: 'Sí Dực Hỏa Lưu', c: 18, cd: 6.8, t: 'dash', d: 2.35, dashDist: 255, range: 255, aimType: 'line', width: 60, stackTag: 'burn', stackApply: 1, desc: 'Tung cánh lửa lướt nhanh né đòn, để lại vệt lông phượng rực cháy.' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Liệt Diễm Kích Bạo', c: 26, cd: 7.5, t: 'fan', d: 2.2, fanCount: 7, range: 470, aimType: 'cone', width: 1.1, stackTag: 'burn', stackDetonate: true, desc: 'Bắn 7 luồng phượng hỏa & kích nổ toàn bộ tầng Cháy Bỏng gây sát thương cực đại!' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Phượng Hoàng Niết Bàn', c: 34, cd: 16.0, t: 'heal', d: 115, range: 170, aimType: 'self_aoe', aoeRadius: 170, selfHealPct: 0.28, cleanse: true, desc: 'Tái sinh trong lửa phượng, xóa debuff & hồi máu khẩn cấp.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Phượng Hoàng Xuyên Vân Kiếp', c: 52, cd: 21.0, t: 'aoe', r: 260, d: 4.85, dotDmg: 1.25, dotDur: 5.0, range: 640, aimType: 'circle', aoeRadius: 260, stackTag: 'burn', stackDetonate: true, desc: 'Hỏa phượng khổng lồ giáng lâm thiêu rụi và kích nổ toàn chiến trường.' },
    ],
    passives: [
      { n: 'Phượng Hỏa Huyết Mạch', desc: '+24 Nội Công & +8% Bạo Kích', bonuses: { skillAtk: 24, crit: 8 } },
      { n: 'Niết Bàn Linh Dực', desc: '+18 Tốc Độ & +50 Nội Năng', bonuses: { spd: 18, mp: 50 } },
    ],
  }),

  // ===== 3. THẤT SÁT KIẾM — Kiếm Tu / Bộc Phát (HAS DASH #2/7 — Slot 1!) =====
  buildFaction({
    id: 'thatsatkiem', n: 'Thất Sát Kiếm', element: 'Kim', roleTag: 'Kiếm Tu / Bộc Phát', archetype: 'sword_burst',
    sprite: 'hero_thanh_van', weaponSprite: 'visual_wpn_1',
    c: '#80deea', d: 'Kiếm khí bạch kim sắc bén, xuyên giáp cực hạn & bộc phát chí mạng', rng: 1, basicRange: 295,
    baseStats: { baseHP: 146, baseMP: 102, baseAtk: 24, baseSkillAtk: 25, baseDef: 7, critRate: 16, critDmg: 190, moveSpeed: 174, attackSpeed: 1.15, armorPen: 0.28, lifeSteal: 0.03, dmgReduction: 0.03, attackRange: 295 },
    statGrowth: { hp: 20, mp: 12, atk: 4.6, skillAtk: 4.7, def: 1.0 },
    statRatings: { dmg: 98, surv: 48, cc: 50, mob: 84 },
    visualSignature: { motion: 'sword_slash', coreColor: '#ffffff', rimColor: '#00b0ff', particleColor: '#80deea', particleShape: 'sword_petal', audioStyle: 'blade', glyph: '劍' },
    skills: [
      { role: 'dash_strike', mechanic: 'dash_strike', n: 'Nhất Kiếm Lưu Quang', c: 15, cd: 4.6, t: 'dash', d: 2.65, dashDist: 265, range: 265, aimType: 'line', width: 48, critBonus: 15, desc: 'Hóa kiếm quang chém xuyên hàng ngũ địch, tăng 15% tỉ lệ chí mạng.' },
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Kiếm Khí Phá Không', c: 14, cd: 2.8, t: 'bolt', d: 3.15, range: 620, aimType: 'line', width: 36, armorPenBonus: 0.30, desc: 'Chém ra đạo kiếm khí bạch kim xuyên thấu toàn bộ kẻ địch thẳng hàng.' },
      { role: 'single_burst', mechanic: 'single_burst', n: 'Thất Sát Trảm Hồn', c: 22, cd: 6.0, t: 'aoe', r: 95, d: 3.95, range: 340, aimType: 'line', width: 42, critBonus: 25, armorPenBonus: 0.35, desc: 'Dồn bảy tầng sát ý chém một kiếm chí mạng đoạt mệnh mục tiêu.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Vạn Kiếm Quy Tông', c: 28, cd: 8.5, t: 'fan', d: 2.35, fanCount: 7, range: 490, aimType: 'cone', width: 1.05, armorBreakDur: 4.0, desc: 'Phóng mưa kiếm khí cắt nát giáp phòng ngự phía trước.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Kiếm Ý Hộ Thân', c: 26, cd: 13.5, t: 'buff', d: 7.5, range: 140, aimType: 'self_aoe', aoeRadius: 140, shieldPct: 0.22, shieldDur: 5.5, reflectPct: 0.40, desc: 'Kiếm khí xoay quanh hộ thể, chặn đòn & phản 40% sát thương bằng kiếm ảnh.' },
      { role: 'ultimate', mechanic: 'line_pierce', n: 'Thất Sát Chân Thân', c: 50, cd: 20.0, t: 'aoe', r: 245, d: 5.15, range: 660, aimType: 'circle', aoeRadius: 245, critBonus: 20, armorPenBonus: 0.40, desc: 'Thiên kiếm khổng lồ giáng xuống chẻ đôi chiến trường, bạo kích cực đại.' },
    ],
    passives: [
      { n: 'Thất Sát Kiếm Tâm', desc: '+20 Công Vật Lý & +10% Bạo Kích', bonuses: { atk: 20, crit: 10 } },
      { n: 'Ngự Kiếm Thanh Phong', desc: '+18 Tốc Độ & +18 Nội Công', bonuses: { spd: 18, skillAtk: 18 } },
    ],
  }),

  // ===== 4. U MINH LINH MIÊU — Sát thủ / Tốc biến (HAS BLINK #3/7 — Slot 1!) =====
  buildFaction({
    id: 'uminhlinhmieu', n: 'U Minh Linh Miêu', element: 'Ám', roleTag: 'Sát thủ / Tốc biến', archetype: 'assassin',
    sprite: 'hero_u_lan', weaponSprite: 'visual_wpn_2',
    c: '#ba68c8', d: 'Thích khách bóng tối, tốc biến áp sát sau lưng & kích nổ ám ấn', rng: 0, basicRange: 120, basicAimType: 'cone',
    baseStats: { baseHP: 126, baseMP: 92, baseAtk: 25, baseSkillAtk: 20, baseDef: 5, critRate: 18, critDmg: 195, moveSpeed: 192, attackSpeed: 1.28, armorPen: 0.24, lifeSteal: 0.08, dmgReduction: 0.01, attackRange: 120 },
    statGrowth: { hp: 16, mp: 11, atk: 4.7, skillAtk: 3.9, def: 0.75 },
    statRatings: { dmg: 95, surv: 42, cc: 58, mob: 98 },
    visualSignature: { motion: 'claw_flurry', coreColor: '#ea80fc', rimColor: '#4a148c', particleColor: '#ba68c8', particleShape: 'claw', audioStyle: 'shadow', glyph: '影' },
    skills: [
      { role: 'blink_backstab', mechanic: 'blink_backstab', n: 'Thuấn Ảnh Miêu Bộ', c: 14, cd: 3.8, t: 'dash', d: 2.9, dashDist: 295, range: 310, aimType: 'line', width: 52, blinkBackstab: true, critBonus: 35, stackTag: 'shadow', stackApply: 2, desc: 'Tốc biến tức thì ra sau lưng kẻ địch, đâm chí mạng +35% crit & gắn 2 Ám Ấn.' },
      { role: 'single_burst', mechanic: 'single_burst', n: 'U Minh Đột Kích', c: 11, cd: 2.1, t: 'aoe', r: 125, d: 2.65, range: 170, aimType: 'cone', width: 1.2, lifesteal: 0.20, stackTag: 'shadow', stackApply: 1, desc: 'Chém song trảo cực nhanh hút 20% máu & tích tầng Ám Ấn.' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Ám Ảnh Khai Hoa', c: 20, cd: 6.2, t: 'aoe', r: 165, d: 2.35, s: 3.0, range: 280, aimType: 'circle', aoeRadius: 165, stackTag: 'shadow', stackDetonate: true, desc: 'Kích nổ toàn bộ Ám Ấn trên kẻ địch, gây sát thương bộc phát nhân tầng!' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'U Minh Bách Trảo', c: 24, cd: 7.5, t: 'aoe', r: 180, d: 3.15, range: 180, aimType: 'self_aoe', aoeRadius: 180, lifesteal: 0.22, critBonus: 15, desc: 'Loạn trảo bóng tối xé nát mọi kẻ địch áp sát quanh thân.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Ảnh Hóa Tiềm Hành', c: 24, cd: 12.5, t: 'buff', d: 7.0, range: 120, aimType: 'self_aoe', aoeRadius: 120, selfHealPct: 0.18, cleanse: true, desc: 'Tan vào bóng tối xóa khống chế, tăng bạo phát đòn kế tiếp.' },
      { role: 'ultimate', mechanic: 'blink_backstab', n: 'U Minh Trảm Ảnh Sát', c: 46, cd: 17.5, t: 'aoe', r: 230, d: 4.75, range: 460, aimType: 'circle', aoeRadius: 230, lifesteal: 0.28, critBonus: 30, stackTag: 'shadow', stackDetonate: true, desc: 'Liên hoàn tốc biến chém vạn đạo ám trảo kết liễu mục tiêu.' },
    ],
    passives: [
      { n: 'Ám Ảnh Thân Pháp', desc: '+30 Tốc Độ & +12% Bạo Kích', bonuses: { spd: 30, crit: 12 } },
      { n: 'Thệ Hồn Miêu Trảo', desc: '+18 Công Vật Lý', bonuses: { atk: 18 } },
    ],
  }),

  // ===== 5. CỬU BẢO LƯU LY THÁP — Hỗ trợ / Trị liệu (ZERO dash) =====
  buildFaction({
    id: 'cuubaoluuly', n: 'Cửu Bảo Lưu Ly Tháp', element: 'Quang', roleTag: 'Hỗ trợ / Trị liệu', archetype: 'support',
    sprite: 'hero_linh_dao', weaponSprite: 'visual_wpn_3',
    c: '#ffd54f', d: 'Bảo tháp thánh quang trị liệu, giải trừ khống chế & triệu hồi tháp tăng công tổ đội', rng: 1, basicRange: 345,
    baseStats: { baseHP: 188, baseMP: 148, baseAtk: 10, baseSkillAtk: 16, baseDef: 11, critRate: 5, critDmg: 145, moveSpeed: 154, attackSpeed: 0.96, armorPen: 0.04, lifeSteal: 0.02, dmgReduction: 0.10, attackRange: 345 },
    statGrowth: { hp: 26, mp: 20, atk: 2.3, skillAtk: 3.1, def: 1.5 },
    statRatings: { dmg: 48, surv: 92, cc: 76, mob: 42 },
    visualSignature: { motion: 'pagoda_halo', coreColor: '#ffffff', rimColor: '#ffd740', particleColor: '#80deea', particleShape: 'prism', audioStyle: 'holy', glyph: '塔' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Lưu Ly Thánh Quang', c: 10, cd: 2.8, t: 'bolt', d: 1.75, range: 540, aimType: 'line', width: 34, desc: 'Phóng tia thánh quang xuyên thấu gây sát thương và lộ tầm nhìn tà ma.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Thất Bảo Giam Cầm', c: 20, cd: 7.5, t: 'aoe', r: 165, d: 1.5, dotDmg: 0.45, dotDur: 4.5, s: 4.2, range: 430, aimType: 'circle', aoeRadius: 165, desc: 'Dựng kết giới Lưu Ly giam chặt tốc độ di chuyển kẻ địch.' },
      { role: 'summon_unit', mechanic: 'summon_unit', n: 'Cửu Bảo Tháp Trấn Trận', c: 28, cd: 14.0, t: 'aoe', r: 180, d: 1.2, range: 300, aimType: 'circle', aoeRadius: 180, summonType: 'pagoda', summonName: 'Lưu Ly Bảo Tháp', summonDur: 12.0, summonPower: 0.85, desc: 'Triệu hồi Bảo Tháp Lưu Ly tồn tại 12s liên tục hồi máu & bắn tia thánh quang.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Lưu Ly Ngọc Thuẫn', c: 24, cd: 11.5, t: 'buff', d: 7.0, range: 220, aimType: 'self_aoe', aoeRadius: 220, shieldPct: 0.36, shieldDur: 6.5, reflectPct: 0.25, fullGuard: true, desc: 'Tạo lớp khiên Lưu Ly 36% HP tối đa bảo vệ bản thân & tổ đội.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Cửu Bảo Chuyển Thế', c: 28, cd: 10.5, t: 'heal', d: 165, range: 260, aimType: 'self_aoe', aoeRadius: 260, selfHealPct: 0.38, fullGuard: true, cleanse: true, partyBuffPct: 0.28, desc: 'Hồi phục sinh lực cực đại, thanh tẩy toàn bộ debuff & tăng +28% công tổ đội!' },
      { role: 'ultimate', mechanic: 'heal_cleanse_buff', n: 'Cửu Bảo Thần Quang Trận', c: 48, cd: 20.0, t: 'aoe', r: 265, d: 2.95, range: 560, aimType: 'circle', aoeRadius: 265, selfHealPct: 0.32, cleanse: true, partyBuffPct: 0.35, desc: 'Huyễn hóa bảo tháp 9 tầng giáng thần quang trừng phạt địch & đại hồi phục đồng minh.' },
    ],
    passives: [
      { n: 'Lưu Ly Bảo Thể', desc: '+190 Sinh Lực & +16 Phòng Thủ', bonuses: { hp: 190, def: 16 } },
      { n: 'Thất Bảo Linh Tuyền', desc: '+85 Nội Năng & +14 Nội Công', bonuses: { mp: 85, skillAtk: 14 } },
    ],
  }),

  // ===== 6. THÁI CỰC ĐẠO MÔN — Phản Đòn / Trận Pháp (ZERO dash) =====
  buildFaction({
    id: 'thaicuc', n: 'Thái Cực Đạo Môn', element: 'Âm Dương', roleTag: 'Phản Đòn / Trận Pháp', archetype: 'counter_tank',
    sprite: 'hero_co_phong', weaponSprite: 'weapon_thaicuc',
    c: '#e0e0e0', d: 'Trận pháp bát quái xoay chuyển, mượn lực đánh lực & phản chấn cực mạnh', rng: 1, basicRange: 265,
    baseStats: { baseHP: 208, baseMP: 118, baseAtk: 15, baseSkillAtk: 19, baseDef: 14, critRate: 7, critDmg: 155, moveSpeed: 152, attackSpeed: 0.94, armorPen: 0.10, lifeSteal: 0.04, dmgReduction: 0.14, attackRange: 265 },
    statGrowth: { hp: 29, mp: 15, atk: 3.3, skillAtk: 3.8, def: 1.85 },
    statRatings: { dmg: 68, surv: 90, cc: 88, mob: 44 },
    visualSignature: { motion: 'taiji_palm', coreColor: '#ffffff', rimColor: '#212121', particleColor: '#cfd8dc', particleShape: 'bagua_rune', audioStyle: 'dao', glyph: '太' },
    skills: [
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Âm Dương Thôi Chưởng', c: 12, cd: 3.2, t: 'bolt', d: 2.15, range: 430, aimType: 'line', width: 44, pullDir: 'out', knockback: 85, desc: 'Đẩy ra chưởng khí trắng-đen xoắn ốc đẩy lùi kẻ địch tiến lại gần.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Bát Quái Tỏa Linh Trận', c: 20, cd: 7.5, t: 'aoe', r: 180, d: 1.85, dotDmg: 0.65, dotDur: 5.0, s: 4.2, range: 380, aimType: 'circle', aoeRadius: 180, desc: 'Mở đồ hình Bát Quái xoay tròn giam cầm và rút linh khí địch 5s.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Tá Lực Đả Lực', c: 22, cd: 9.5, t: 'buff', d: 6.5, range: 165, aimType: 'self_aoe', aoeRadius: 165, shieldPct: 0.35, shieldDur: 6.0, reflectPct: 0.55, fullGuard: true, desc: 'Mượn lực đánh lực: khiên 35% HP & phản 55% sát thương trở lại kẻ tấn công!' },
      { role: 'chain_bounce', mechanic: 'chain_bounce', n: 'Lưỡng Nghi Luân Chuyển', c: 24, cd: 7.8, t: 'aoe', r: 220, d: 2.2, chainCount: 5, range: 440, aimType: 'line', width: 42, desc: 'Phóng luồng khí âm dương nảy bật liên hoàn qua 5 kẻ địch.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Thái Cực Điều Hòa', c: 26, cd: 12.0, t: 'heal', d: 125, range: 170, aimType: 'self_aoe', aoeRadius: 170, selfHealPct: 0.26, cleanse: true, desc: 'Điều hòa âm dương trong thân, thanh tẩy suy yếu & hồi sinh lực.' },
      { role: 'ultimate', mechanic: 'pull_or_knockback', n: 'Vô Cực Sinh Thái Cực', c: 48, cd: 20.0, t: 'aoe', r: 265, d: 3.9, s: 4.0, pullDir: 'in', range: 500, aimType: 'circle', aoeRadius: 265, desc: 'Khổng lồ Thái Cực Đồ hút chặt toàn bộ kẻ địch vào tâm rồi chấn nổ.' },
    ],
    passives: [
      { n: 'Âm Dương Điều Hòa', desc: '+160 Sinh Lực, +55 Nội Năng & +15 Phòng Thủ', bonuses: { hp: 160, mp: 55, def: 15 } },
      { n: 'Tá Lực Đả Lực', desc: '+16 Nội Công & +6% Bạo Kích', bonuses: { skillAtk: 16, crit: 6 } },
    ],
  }),

  // ===== 7. HÀN BĂNG TUYẾT CUNG — Pháp sư / Đóng Băng (ZERO dash) =====
  buildFaction({
    id: 'hanbang', n: 'Hàn Băng Tuyết Cung', element: 'Băng', roleTag: 'Pháp sư / Đóng Băng', archetype: 'frost_mage',
    sprite: 'hero_bang_tuyet', weaponSprite: 'weapon_hanbang',
    c: '#80deea', d: 'Đóng băng diện rộng, tích tầng Băng Sương rồi kích nổ vỡ vụn', rng: 1, basicRange: 350,
    baseStats: { baseHP: 148, baseMP: 132, baseAtk: 12, baseSkillAtk: 24, baseDef: 8, critRate: 11, critDmg: 170, moveSpeed: 154, attackSpeed: 0.98, armorPen: 0.14, lifeSteal: 0.01, dmgReduction: 0.05, attackRange: 350 },
    statGrowth: { hp: 20, mp: 18, atk: 2.6, skillAtk: 4.5, def: 1.1 },
    statRatings: { dmg: 86, surv: 62, cc: 97, mob: 45 },
    visualSignature: { motion: 'frost_thrust', coreColor: '#e0f7fa', rimColor: '#00acc1', particleColor: '#b3e5fc', particleShape: 'snowflake', audioStyle: 'ice', glyph: '冰' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Hàn Băng Thương Kích', c: 12, cd: 2.7, t: 'bolt', d: 2.45, s: 2.5, range: 540, aimType: 'line', width: 34, stackTag: 'frost', stackApply: 2, desc: 'Phóng mũi thương băng xuyên thấu gắn 2 tầng Hàn Sương & làm chậm.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Băng Trụ Phong Ấn', c: 20, cd: 7.0, t: 'aoe', r: 160, d: 2.1, s: 4.8, range: 430, aimType: 'circle', aoeRadius: 160, trapDur: 11, trapRadius: 130, stackTag: 'frost', stackApply: 2, desc: 'Đặt trận băng dưới đất, địch chạm vào bị đóng băng cứng 4.8s.' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Toái Băng Phá Không', c: 22, cd: 6.5, t: 'aoe', r: 185, d: 2.35, range: 460, aimType: 'circle', aoeRadius: 185, stackTag: 'frost', stackDetonate: true, desc: 'Kích vỡ toàn bộ tầng Hàn Sương gây sát thương băng nổ cực mạnh!' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Bạo Tuyết Liên Thiên', c: 28, cd: 9.5, t: 'aoe', r: 225, d: 2.15, dotDmg: 0.95, dotDur: 5.5, s: 3.5, range: 480, aimType: 'circle', aoeRadius: 225, stackTag: 'frost', stackApply: 1, desc: 'Gọi bão tuyết dày đặc phủ kín 5.5s làm chậm & rút máu liên tục.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Hàn Băng Ngọc Giáp', c: 28, cd: 13.5, t: 'buff', d: 8.0, range: 140, aimType: 'self_aoe', aoeRadius: 140, shieldPct: 0.30, shieldDur: 6.5, reflectPct: 0.30, fullGuard: true, desc: 'Khoác băng giáp tinh thể chặn 30% HP & phản hàn khí làm chậm địch.' },
      { role: 'ultimate', mechanic: 'stack_detonate', n: 'Tuyệt Đối Linh Độ · Băng Phong', c: 50, cd: 21.0, t: 'aoe', r: 270, d: 4.45, s: 5.5, range: 580, aimType: 'circle', aoeRadius: 270, stackTag: 'frost', stackDetonate: true, desc: 'Đóng băng tuyệt đối cả vùng rồi làm vỡ vụn mọi khối băng.' },
    ],
    passives: [
      { n: 'Băng Tâm Ngọc Cốt', desc: '+22 Nội Công & +11 Phòng Thủ', bonuses: { skillAtk: 22, def: 11 } },
      { n: 'Hàn Sương Hộ Thể', desc: '+140 Sinh Lực & +50 Nội Năng', bonuses: { hp: 140, mp: 50 } },
    ],
  }),

  // ===== 8. CỬU TIÊU LÔI ĐIỆN — Pháp sư / Lôi Điện (HAS BLINK #4/7 — Slot 4!) =====
  buildFaction({
    id: 'cuutieuloi', n: 'Cửu Tiêu Lôi Điện', element: 'Lôi', roleTag: 'Pháp sư / Lôi Điện', archetype: 'lightning_mage',
    sprite: 'hero_thanh_van', weaponSprite: 'weapon_cuutieuloi',
    c: '#b388ff', d: 'Chuỗi sét phân nhánh giật liên hoàn & dịch chuyển tia chớp cực nhanh', rng: 1, basicRange: 345,
    baseStats: { baseHP: 134, baseMP: 122, baseAtk: 14, baseSkillAtk: 26, baseDef: 6, critRate: 15, critDmg: 184, moveSpeed: 178, attackSpeed: 1.18, armorPen: 0.20, lifeSteal: 0.02, dmgReduction: 0.02, attackRange: 345 },
    statGrowth: { hp: 18, mp: 16, atk: 3.0, skillAtk: 4.8, def: 0.8 },
    statRatings: { dmg: 94, surv: 46, cc: 70, mob: 89 },
    visualSignature: { motion: 'thunder_snap', coreColor: '#ffffff', rimColor: '#7c4dff', particleColor: '#40c4ff', particleShape: 'spark', audioStyle: 'thunder', glyph: '雷' },
    skills: [
      { role: 'chain_bounce', mechanic: 'chain_bounce', n: 'Lôi Quang Điện Thiểm', c: 12, cd: 2.3, t: 'bolt', d: 2.45, chainCount: 4, range: 560, aimType: 'line', width: 32, desc: 'Bắn tia sét nhảy giật liên hoàn qua tối đa 4 mục tiêu gần nhau.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Lôi Ngục Tỏa Liên', c: 22, cd: 7.5, t: 'aoe', r: 165, d: 2.0, dotDmg: 0.85, dotDur: 4.5, s: 3.8, range: 440, aimType: 'circle', aoeRadius: 165, desc: 'Dựng lồng sét tê liệt kẻ địch và phóng điện giật liên tục 4.5s.' },
      { role: 'chain_bounce', mechanic: 'chain_bounce', n: 'Liên Hoàn Thiên Lôi', c: 28, cd: 7.8, t: 'aoe', r: 240, d: 2.95, chainCount: 6, range: 520, aimType: 'circle', aoeRadius: 240, critBonus: 18, desc: 'Giáng chuỗi thiên lôi nảy bật 6 lần cực nhanh giữa đám đông.' },
      { role: 'dash_strike', mechanic: 'dash_strike', n: 'Hóa Lôi Thuấn Di', c: 17, cd: 5.2, t: 'dash', d: 2.65, dashDist: 290, range: 290, aimType: 'line', width: 54, desc: 'Biến thành tia chớp lướt xuyên qua chiến trường gây tê liệt.' },
      { role: 'single_burst', mechanic: 'single_burst', n: 'Lôi Thần Phạt Thế', c: 26, cd: 6.8, t: 'aoe', r: 100, d: 3.85, range: 540, aimType: 'circle', aoeRadius: 100, critBonus: 22, armorPenBonus: 0.25, desc: 'Gọi cột sét đơn điểm đánh trúng chí mạng xuyên kháng.' },
      { role: 'ultimate', mechanic: 'chain_bounce', n: 'Cửu Tiêu Thần Lôi Kiếp', c: 52, cd: 20.5, t: 'aoe', r: 265, d: 4.9, chainCount: 6, s: 3.8, range: 620, aimType: 'circle', aoeRadius: 265, desc: 'Cột thiên lôi khổng lồ giáng xuống rồi phân nhánh hủy diệt toàn bộ địch.' },
    ],
    passives: [
      { n: 'Lôi Điện Thần Tốc', desc: '+26 Tốc Độ & +9% Bạo Kích', bonuses: { spd: 26, crit: 9 } },
      { n: 'Cửu Tiêu Lôi Tâm', desc: '+22 Nội Công', bonuses: { skillAtk: 22 } },
    ],
  }),

  // ===== 9. VẠN ĐỘC GIÁO — Độc Sư / Rút Máu (ZERO dash) =====
  buildFaction({
    id: 'vandoc', n: 'Vạn Độc Giáo', element: 'Độc', roleTag: 'Độc Sư / Rút Máu', archetype: 'dot_master',
    sprite: 'hero_u_lan', weaponSprite: 'weapon_vandoc',
    c: '#76ff03', d: 'Tích tầng Cổ Độc ăn mòn liên tục, đặt bẫy chướng khí & kích nổ kịch độc', rng: 1, basicRange: 315,
    baseStats: { baseHP: 166, baseMP: 120, baseAtk: 13, baseSkillAtk: 22, baseDef: 9, critRate: 8, critDmg: 158, moveSpeed: 158, attackSpeed: 1.04, armorPen: 0.18, lifeSteal: 0.06, dmgReduction: 0.05, attackRange: 315 },
    statGrowth: { hp: 23, mp: 16, atk: 2.9, skillAtk: 4.2, def: 1.2 },
    statRatings: { dmg: 85, surv: 72, cc: 86, mob: 48 },
    visualSignature: { motion: 'poison_cast', coreColor: '#ccff90', rimColor: '#6a1b9a', particleColor: '#76ff03', particleShape: 'poison_drop', audioStyle: 'poison', glyph: '毒' },
    skills: [
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Bích Độc Tiễn', c: 10, cd: 2.0, t: 'bolt', d: 1.85, s: 2.2, range: 500, aimType: 'line', width: 32, stackTag: 'poison', stackApply: 2, armorBreakDur: 3.5, desc: 'Bắn độc châm nhanh gắn 2 tầng Cổ Độc & ăn mòn giáp địch.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Vạn Độc Lưới Cổ', c: 20, cd: 7.0, t: 'aoe', r: 170, d: 1.7, s: 4.4, range: 420, aimType: 'circle', aoeRadius: 170, trapDur: 13, trapRadius: 135, stackTag: 'poison', stackApply: 2, desc: 'Giăng bẫy cổ trùng tàng hình, địch dẫm phải trúng độc & trói chân 4.4s.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Độc Vụ Chướng Khí', c: 22, cd: 8.5, t: 'aoe', r: 190, d: 1.55, dotDmg: 1.15, dotDur: 6.0, s: 2.5, range: 420, aimType: 'circle', aoeRadius: 190, stackTag: 'poison', stackApply: 1, desc: 'Rải đầm chướng khí tím-lục 6s rút máu độc liên tục & cộng dồn Cổ Độc.' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Thiên Cổ Bộc Phát', c: 26, cd: 7.2, t: 'aoe', r: 210, d: 2.25, range: 460, aimType: 'circle', aoeRadius: 210, stackTag: 'poison', stackDetonate: true, desc: 'Kích nổ toàn bộ tầng Cổ Độc trên kẻ địch gây bùng nổ độc sát khổng lồ!' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Dĩ Độc Công Độc', c: 26, cd: 12.5, t: 'heal', d: 120, range: 160, aimType: 'self_aoe', aoeRadius: 160, selfHealPct: 0.27, cleanse: true, desc: 'Luyện hóa độc khí thành sinh lực & giải sạch mọi trạng thái bất lợi.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Vạn Độc Phệ Thiên Chướng', c: 48, cd: 20.0, t: 'aoe', r: 270, d: 3.75, dotDmg: 1.35, dotDur: 6.5, s: 4.5, range: 560, aimType: 'circle', aoeRadius: 270, stackTag: 'poison', stackDetonate: true, desc: 'Độc chướng bao trùm 6.5s vừa kích nổ độc cũ vừa ăn mòn mọi sinh linh.' },
    ],
    passives: [
      { n: 'Bách Độc Bất Xâm', desc: '+160 Sinh Lực & +13 Phòng Thủ', bonuses: { hp: 160, def: 13 } },
      { n: 'Cổ Độc Thấm Xương', desc: '+21 Nội Công', bonuses: { skillAtk: 21 } },
    ],
  }),

  // ===== 10. HUYẾT SÁT MA TÔNG — Cuồng Chiến / Hút Máu (HAS DASH #5/7 — Slot 2!) =====
  buildFaction({
    id: 'huyetsat', n: 'Huyết Sát Ma Tông', element: 'Huyết', roleTag: 'Cuồng Chiến / Hút Máu', archetype: 'berserker',
    sprite: 'hero_xich_diem', weaponSprite: 'weapon_huyetsat',
    c: '#ff1744', d: 'Huyết đao đỏ thẫm, tế máu cuồng hóa tăng công & hút máu điên cuồng', rng: 0, basicRange: 140, basicAimType: 'cone',
    baseStats: { baseHP: 196, baseMP: 74, baseAtk: 25, baseSkillAtk: 16, baseDef: 9, critRate: 14, critDmg: 185, moveSpeed: 170, attackSpeed: 1.12, armorPen: 0.22, lifeSteal: 0.14, dmgReduction: 0.05, attackRange: 140 },
    statGrowth: { hp: 27, mp: 9, atk: 4.7, skillAtk: 3.2, def: 1.2 },
    statRatings: { dmg: 93, surv: 76, cc: 52, mob: 79 },
    visualSignature: { motion: 'blood_cleave', coreColor: '#ff8a80', rimColor: '#b71c1c', particleColor: '#ff1744', particleShape: 'blood_drop', audioStyle: 'blood', glyph: '血' },
    skills: [
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Huyết Đao Trảm', c: 10, cd: 2.3, t: 'aoe', r: 158, d: 2.65, range: 175, aimType: 'cone', width: 1.35, lifesteal: 0.24, desc: 'Chém huyết đao đỏ thẫm hút 24% sát thương chuyển thành sinh lực.' },
      { role: 'dash_strike', mechanic: 'dash_strike', n: 'Huyết Ảnh Cuồng Sát', c: 15, cd: 5.0, t: 'dash', d: 2.75, dashDist: 255, range: 255, aimType: 'line', width: 58, lifesteal: 0.22, desc: 'Lao thẳng hóa huyết quang chém xuyên kẻ địch và hút máu.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Huyết Hải Câu Hồn', c: 18, cd: 7.5, t: 'aoe', r: 185, d: 2.15, s: 3.0, pullDir: 'in', range: 310, aimType: 'circle', aoeRadius: 185, lifesteal: 0.20, desc: 'Kéo giật toàn bộ kẻ địch vào tầm huyết đao để càn quét.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Huyết Sát Liên Hoàn Đao', c: 24, cd: 7.8, t: 'aoe', r: 205, d: 3.35, range: 205, aimType: 'self_aoe', aoeRadius: 205, lifesteal: 0.28, desc: 'Vung đao huyết sát xoay vòng hút cạn sinh cơ mọi kẻ xung quanh.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Nhiên Huyết Cuồng Ma', c: 16, cd: 12.0, t: 'buff', d: 10.0, range: 140, aimType: 'self_aoe', aoeRadius: 140, hpSacrificePct: 0.14, cleanse: true, desc: 'Tế 14% HP hiện tại để cuồng hóa tăng ×2.45 sát thương trong 10s!' },
      { role: 'ultimate', mechanic: 'cone_cleave', n: 'Tu La Huyết Hải Diệt Thế', c: 46, cd: 19.5, t: 'aoe', r: 255, d: 4.85, range: 420, aimType: 'circle', aoeRadius: 255, lifesteal: 0.35, critBonus: 18, desc: 'Huyết đao khổng lồ bổ xuống tạo biển máu hút lại 35% sát thương.' },
    ],
    passives: [
      { n: 'Huyết Sát Ma Thể', desc: '+22 Công Vật Lý & +150 Sinh Lực', bonuses: { atk: 22, hp: 150 } },
      { n: 'Cuồng Huyết Bạo Phát', desc: '+10% Bạo Kích', bonuses: { crit: 10 } },
    ],
  }),

  // ===== 11. THANH PHONG TIÊU DAO PHÁI — Du Hiệp / Cơ Động (HAS DASH #6/7 — Slot 2!) =====
  buildFaction({
    id: 'thanhphong', n: 'Thanh Phong Tiêu Dao Phái', element: 'Phong', roleTag: 'Du Hiệp / Cơ Động', archetype: 'wind_ranger',
    sprite: 'hero_co_phong', weaponSprite: 'weapon_thanhphong',
    c: '#64ffda', d: 'Quạt ngọc lốc xoáy đẩy lùi kẻ địch, thả diều tầm xa & cơ động bậc nhất', rng: 1, basicRange: 345,
    baseStats: { baseHP: 144, baseMP: 115, baseAtk: 17, baseSkillAtk: 22, baseDef: 7, critRate: 13, critDmg: 174, moveSpeed: 190, attackSpeed: 1.22, armorPen: 0.14, lifeSteal: 0.02, dmgReduction: 0.03, attackRange: 345 },
    statGrowth: { hp: 19, mp: 14, atk: 3.5, skillAtk: 4.2, def: 0.95 },
    statRatings: { dmg: 81, surv: 56, cc: 75, mob: 96 },
    visualSignature: { motion: 'fan_sweep', coreColor: '#e0f2f1', rimColor: '#00bfa5', particleColor: '#64ffda', particleShape: 'wind_blade', audioStyle: 'wind', glyph: '風' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Thanh Phong Phiến Nhẫn', c: 10, cd: 2.0, t: 'bolt', d: 2.25, range: 540, aimType: 'line', width: 38, knockback: 50, desc: 'Vẩy quạt ngọc bắn lưỡi gió siêu nhanh đẩy lùi địch.' },
      { role: 'dash_strike', mechanic: 'dash_strike', n: 'Ngự Phong Thập Lý', c: 14, cd: 4.0, t: 'dash', d: 2.0, dashDist: 305, range: 305, aimType: 'line', width: 54, desc: 'Cưỡi gió lướt cực xa, dễ dàng thả diều giữ khoảng cách.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Lốc Xoáy Tiêu Dao', c: 20, cd: 6.8, t: 'aoe', r: 175, d: 2.1, s: 3.5, pullDir: 'out', knockback: 110, range: 450, aimType: 'circle', aoeRadius: 175, desc: 'Triệu hồi cột lốc xoáy thổi văng kẻ địch ra xa.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Cuồng Phong Bạo Vũ', c: 24, cd: 7.2, t: 'fan', d: 2.05, fanCount: 7, range: 490, aimType: 'cone', width: 1.2, desc: 'Vung quạt tạo 7 luồng phong nhận quét sạch trước mặt.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Tiêu Dao Phong Thuẫn', c: 24, cd: 12.0, t: 'buff', d: 8.5, range: 140, aimType: 'self_aoe', aoeRadius: 140, shieldPct: 0.24, shieldDur: 6.0, reflectPct: 0.25, fullGuard: true, desc: 'Gió lốc hộ thân chặn đòn & tăng tốc xuất chiêu.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Cửu Thiên Cuồng Phong Trận', c: 46, cd: 18.5, t: 'aoe', r: 265, d: 3.9, dotDmg: 0.95, dotDur: 5.0, s: 3.5, pullDir: 'in', range: 600, aimType: 'circle', aoeRadius: 265, desc: 'Siêu lốc xoáy gió xanh hút cuốn & xé toạc cả vùng trong 5s.' },
    ],
    passives: [
      { n: 'Tiêu Dao Thân Pháp', desc: '+32 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 32, crit: 6 } },
      { n: 'Thanh Phong Linh Khí', desc: '+18 Nội Công & +45 Nội Năng', bonuses: { skillAtk: 18, mp: 45 } },
    ],
  }),

  // ===== 12. KIM CƯƠNG TỰ (THỂ TU) — Thể Tu / Đỡ Đòn (ZERO dash) =====
  buildFaction({
    id: 'kimcuong', n: 'Kim Cương Tự (Thể Tu)', element: 'Phật Quang', roleTag: 'Thể Tu / Đỡ Đòn', archetype: 'tank',
    sprite: 'hero_xich_diem', weaponSprite: 'weapon_kimcuong',
    c: '#ffca28', d: 'Kim thân bất hoại giáp cao nhất đại lục, khiêu khích & phản sát thương', rng: 0, basicRange: 130, basicAimType: 'cone',
    baseStats: { baseHP: 248, baseMP: 88, baseAtk: 15, baseSkillAtk: 14, baseDef: 18, critRate: 5, critDmg: 145, moveSpeed: 142, attackSpeed: 0.86, armorPen: 0.08, lifeSteal: 0.03, dmgReduction: 0.20, attackRange: 130 },
    statGrowth: { hp: 36, mp: 11, atk: 3.0, skillAtk: 2.7, def: 2.4 },
    statRatings: { dmg: 54, surv: 98, cc: 85, mob: 35 },
    visualSignature: { motion: 'buddha_palm', coreColor: '#fff9c4', rimColor: '#ff8f00', particleColor: '#ffd740', particleShape: 'lotus', audioStyle: 'bell', glyph: '佛' },
    skills: [
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Kim Cang Phục Ma Chưởng', c: 11, cd: 3.2, t: 'aoe', r: 160, d: 1.9, range: 170, aimType: 'cone', width: 1.35, armorBreakDur: 4.0, desc: 'Đánh ra chưởng ấn Phật quang chấn địch & giảm giáp.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Sư Tử Hống · Trấn Yêu', c: 18, cd: 7.2, t: 'aoe', r: 195, d: 1.75, s: 4.5, pullDir: 'in', tauntRadius: 280, range: 260, aimType: 'self_aoe', aoeRadius: 195, desc: 'Tiếng rống Phật môn kéo gom & khiêu khích toàn bộ quái quanh thân!' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Kim Chung Tráo Phản Chấn', c: 22, cd: 10.5, t: 'buff', d: 7.5, range: 165, aimType: 'self_aoe', aoeRadius: 165, shieldPct: 0.45, shieldDur: 7.5, reflectPct: 0.50, fullGuard: true, desc: 'Bật đại chuông vàng chắn 45% HP tối đa & phản 50% sát thương!' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Thập Bát La Hán Trận', c: 26, cd: 9.5, t: 'aoe', r: 215, d: 1.85, dotDmg: 0.65, dotDur: 5.0, s: 2.8, range: 215, aimType: 'self_aoe', aoeRadius: 215, desc: 'Dựng đại trận La Hán quanh thân trấn áp & đốt sát tà ma 5s.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Kim Cương Bất Hoại Thân', c: 28, cd: 13.5, t: 'heal', d: 155, range: 170, aimType: 'self_aoe', aoeRadius: 170, selfHealPct: 0.34, fullGuard: true, cleanse: true, desc: 'Kích hoạt Kim Thân vàng rực, hồi 34% máu, đầy Cương Khí & miễn nhiễm khống chế.' },
      { role: 'ultimate', mechanic: 'pull_or_knockback', n: 'Như Lai Thần Chưởng', c: 48, cd: 21.0, t: 'aoe', r: 265, d: 3.45, s: 4.8, pullDir: 'out', knockback: 120, range: 440, aimType: 'circle', aoeRadius: 265, desc: 'Bàn tay Phật quang khổng lồ giáng xuống trấn áp & hất văng cả đội hình địch.' },
    ],
    passives: [
      { n: 'Kim Cang Bất Hoại', desc: '+260 Sinh Lực & +24 Phòng Thủ', bonuses: { hp: 260, def: 24 } },
      { n: 'La Hán Thần Lực', desc: '+14 Công Vật Lý & +8 Phòng Thủ', bonuses: { atk: 14, def: 8 } },
    ],
  }),

  // ===== 13. TINH THẦN CÁC — Pháp sư / Pháo Đài (ZERO dash) =====
  buildFaction({
    id: 'tinhthan', n: 'Tinh Thần Các', element: 'Tinh Tú', roleTag: 'Pháp sư / Pháo Đài', archetype: 'artillery_mage',
    sprite: 'hero_linh_dao', weaponSprite: 'weapon_tinhthan',
    c: '#7986cb', d: 'Pháo đài tầm siêu xa gọi mưa sao băng & thiên thạch oanh tạc hủy diệt', rng: 1, basicRange: 395,
    baseStats: { baseHP: 130, baseMP: 142, baseAtk: 11, baseSkillAtk: 28, baseDef: 6, critRate: 14, critDmg: 188, moveSpeed: 146, attackSpeed: 0.92, armorPen: 0.22, lifeSteal: 0.01, dmgReduction: 0.02, attackRange: 395 },
    statGrowth: { hp: 17, mp: 19, atk: 2.4, skillAtk: 5.1, def: 0.8 },
    statRatings: { dmg: 97, surv: 40, cc: 72, mob: 38 },
    visualSignature: { motion: 'star_invoke', coreColor: '#fff59d', rimColor: '#3949ab', particleColor: '#ffd54f', particleShape: 'star', audioStyle: 'astral', glyph: '星' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Tinh Quang Kiếm Tiễn', c: 12, cd: 2.5, t: 'bolt', d: 2.7, range: 640, aimType: 'line', width: 32, desc: 'Phóng tia sáng sao tầm siêu xa xuyên qua nhiều mục tiêu.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Bắc Đẩu Tỏa Tinh Trận', c: 22, cd: 8.0, t: 'aoe', r: 185, d: 2.1, dotDmg: 0.9, dotDur: 5.0, s: 4.0, range: 540, aimType: 'circle', aoeRadius: 185, desc: 'Vẽ chòm sao Bắc Đẩu giam giữ và bắn tinh quang xuống liên tục.' },
      { role: 'single_burst', mechanic: 'single_burst', n: 'Thiên Tinh Tỏa Định', c: 22, cd: 6.0, t: 'aoe', r: 105, d: 4.1, range: 620, aimType: 'circle', aoeRadius: 105, critBonus: 25, armorPenBonus: 0.30, desc: 'Gọi 1 khối thiên thạch tinh tú rơi chính xác gây sát thương hủy diệt đơn mục tiêu.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Lưu Tinh Mưa Sao Băng', c: 30, cd: 10.0, t: 'aoe', r: 235, d: 2.65, dotDmg: 1.2, dotDur: 5.0, range: 580, aimType: 'circle', aoeRadius: 235, desc: 'Gọi hàng chục ngôi sao băng oanh tạc diện rộng suốt 5 giây.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Tinh Tú Chiếu Mệnh', c: 28, cd: 14.5, t: 'buff', d: 9.0, range: 150, aimType: 'self_aoe', aoeRadius: 150, shieldPct: 0.25, shieldDur: 6.0, fullGuard: true, desc: 'Ánh sao gia hộ dựng màn chắn tinh quang & tăng bạo phát kỹ năng.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Cửu Thiên Tinh Hà Trụy Lạc', c: 54, cd: 23.0, t: 'aoe', r: 285, d: 5.2, dotDmg: 1.4, dotDur: 5.5, range: 680, aimType: 'circle', aoeRadius: 285, desc: 'Kéo cả dải ngân hà & đại thiên thạch giáng xuống nghiền nát chiến trường.' },
    ],
    passives: [
      { n: 'Tinh Tú Linh Mạch', desc: '+26 Nội Công & +65 Nội Năng', bonuses: { skillAtk: 26, mp: 65 } },
      { n: 'Thiên Tinh Chuẩn Xác', desc: '+10% Bạo Kích', bonuses: { crit: 10 } },
    ],
  }),

  // ===== 14. KHÔI LỖI MÔN — Triệu hồi / Cơ Quan (ZERO dash) =====
  buildFaction({
    id: 'khoiloi', n: 'Khôi Lỗi Môn', element: 'Cơ Quan', roleTag: 'Triệu hồi / Cơ Quan', archetype: 'summoner_mech',
    sprite: 'hero_huyen_anh', weaponSprite: 'weapon_khoiloi',
    c: '#ffb74d', d: 'Triệu hồi Khôi Lỗi đồng vàng chiến đấu độc lập, gài bẫy cơ quan & bắn nỏ', rng: 1, basicRange: 320,
    baseStats: { baseHP: 170, baseMP: 124, baseAtk: 17, baseSkillAtk: 21, baseDef: 11, critRate: 9, critDmg: 162, moveSpeed: 156, attackSpeed: 1.05, armorPen: 0.16, lifeSteal: 0.02, dmgReduction: 0.08, attackRange: 320 },
    statGrowth: { hp: 24, mp: 16, atk: 3.4, skillAtk: 4.1, def: 1.45 },
    statRatings: { dmg: 80, surv: 78, cc: 82, mob: 47 },
    visualSignature: { motion: 'puppet_string', coreColor: '#ffe082', rimColor: '#8d6e63', particleColor: '#ffb74d', particleShape: 'gear', audioStyle: 'mech', glyph: '機' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Cơ Quan Liên Tiễn', c: 10, cd: 2.2, t: 'bolt', d: 2.25, range: 520, aimType: 'line', width: 32, desc: 'Bắn mũi tên nỏ đồng vàng xuyên giáp tốc độ cao.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Bẫy Cơ Quan Bánh Răng', c: 18, cd: 6.5, t: 'aoe', r: 160, d: 2.35, s: 4.0, range: 410, aimType: 'circle', aoeRadius: 160, trapDur: 15, trapRadius: 130, desc: 'Gài bẫy bánh răng đồng xuống đất, địch giẫm vào bị nghiền nát & trói 4s.' },
      { role: 'summon_unit', mechanic: 'summon_unit', n: 'Triệu Hoán Kim Giáp Khôi Lỗi', c: 28, cd: 12.5, t: 'aoe', r: 150, d: 1.5, range: 280, aimType: 'circle', aoeRadius: 150, summonType: 'puppet', summonName: 'Kim Giáp Khôi Lỗi', summonDur: 16.0, summonPower: 1.35, desc: 'Triệu hồi Kim Giáp Khôi Lỗi tự động truy kích tấn công địch suốt 16 giây!' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Bách Tiễn Cơ Quan Hộp', c: 26, cd: 8.0, t: 'fan', d: 2.05, fanCount: 8, range: 480, aimType: 'cone', width: 1.15, desc: 'Mở hộp cơ quan bắn 8 loạt mũi tên đồng vàng càn quét.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Cơ Quan Giáp Hộ Vệ', c: 26, cd: 13.0, t: 'buff', d: 8.0, range: 145, aimType: 'self_aoe', aoeRadius: 145, shieldPct: 0.30, shieldDur: 6.5, reflectPct: 0.30, fullGuard: true, desc: 'Kích hoạt vòng giáp bánh răng chặn 30% HP & bắn mảnh đồng phản đòn.' },
      { role: 'ultimate', mechanic: 'summon_unit', n: 'Thiên Công Cự Lỗi Giáng Lâm', c: 50, cd: 22.0, t: 'aoe', r: 255, d: 3.9, range: 500, aimType: 'circle', aoeRadius: 255, summonType: 'titan_puppet', summonName: 'Thiên Công Cự Lỗi', summonDur: 18.0, summonPower: 2.1, desc: 'Thả Cự Khôi Lỗi đập nổ chiến trường rồi tiếp tục càn quét suốt 18 giây!' },
    ],
    passives: [
      { n: 'Cơ Quan Tinh Xảo', desc: '+17 Công Vật Lý, +17 Nội Công & +12 Phòng Thủ', bonuses: { atk: 17, skillAtk: 17, def: 12 } },
      { n: 'Bánh Răng Linh Động', desc: '+15 Tốc Độ & +120 Sinh Lực', bonuses: { spd: 15, hp: 120 } },
    ],
  }),

  // ===== 15. NGỰ THÚ TÔNG — Triệu hồi / Linh Thú (HAS DASH #7/7 — Slot 4!) =====
  buildFaction({
    id: 'nguthu', n: 'Ngự Thú Tông', element: 'Thú Hồn', roleTag: 'Triệu hồi / Linh Thú', archetype: 'beast_summoner',
    sprite: 'hero_phuong_vu', weaponSprite: 'weapon_nguthu',
    c: '#ffab40', d: 'Triệu hồi Linh Thú đồng chiến, hợp thể mãnh thú & lao xé săn mồi', rng: 0, basicRange: 175, basicAimType: 'cone',
    baseStats: { baseHP: 192, baseMP: 105, baseAtk: 21, baseSkillAtk: 18, baseDef: 11, critRate: 11, critDmg: 170, moveSpeed: 176, attackSpeed: 1.10, armorPen: 0.14, lifeSteal: 0.05, dmgReduction: 0.08, attackRange: 175 },
    statGrowth: { hp: 27, mp: 13, atk: 4.1, skillAtk: 3.6, def: 1.4 },
    statRatings: { dmg: 84, surv: 81, cc: 68, mob: 82 },
    visualSignature: { motion: 'beast_roar', coreColor: '#ffe082', rimColor: '#e65100', particleColor: '#ffab40', particleShape: 'beast_fang', audioStyle: 'beast', glyph: '獸' },
    skills: [
      { role: 'summon_unit', mechanic: 'summon_unit', n: 'Triệu Hoán Bạch Hổ Hồn', c: 22, cd: 11.0, t: 'aoe', r: 140, d: 1.85, range: 320, aimType: 'circle', aoeRadius: 140, summonType: 'beast_tiger', summonName: 'Linh Thú Bạch Hổ', summonDur: 15.0, summonPower: 1.45, desc: 'Triệu hồi Linh Thú Bạch Hổ lao cắn xé kẻ địch suốt 15 giây!' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Bách Thú Uy Áp', c: 18, cd: 7.2, t: 'aoe', r: 180, d: 2.0, s: 4.0, pullDir: 'out', knockback: 75, range: 320, aimType: 'self_aoe', aoeRadius: 180, desc: 'Tiếng gầm thú vương chấn nhiếp làm chậm & đẩy lùi kẻ địch.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Vạn Thú Bôn Đằng', c: 26, cd: 8.2, t: 'fan', d: 2.2, fanCount: 6, range: 440, aimType: 'cone', width: 1.15, desc: 'Phóng đàn hư ảnh mãnh thú càn quét phía trước.' },
      { role: 'dash_strike', mechanic: 'dash_strike', n: 'Thiên Lang Tật Bôn', c: 16, cd: 5.2, t: 'dash', d: 2.5, dashDist: 275, range: 275, aimType: 'line', width: 58, desc: 'Hợp thể bóng sói hoang lao xé cực nhanh tiếp cận con mồi.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Thú Hồn Hợp Thể', c: 28, cd: 13.5, t: 'buff', d: 10.0, range: 150, aimType: 'self_aoe', aoeRadius: 150, fullGuard: true, selfHealPct: 0.22, partyBuffPct: 0.20, desc: 'Hợp thể Thú Hồn tăng mạnh công thủ cho bản thân & Linh Thú.' },
      { role: 'ultimate', mechanic: 'summon_unit', n: 'Thái Cổ Thú Vương Giáng Lâm', c: 50, cd: 22.0, t: 'aoe', r: 260, d: 4.1, range: 500, aimType: 'circle', aoeRadius: 260, summonType: 'beast_king', summonName: 'Thái Cổ Thú Vương', summonDur: 18.0, summonPower: 2.2, desc: 'Triệu hồi Thái Cổ Thú Vương giáng lâm càn quét suốt 18 giây!' },
    ],
    passives: [
      { n: 'Man Thú Chi Lực', desc: '+20 Công Vật Lý & +170 Sinh Lực', bonuses: { atk: 20, hp: 170 } },
      { n: 'Linh Thú Đồng Hành', desc: '+20 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 20, crit: 6 } },
    ],
  }),

  // ===== 16. ÂM LUẬT CUNG — Hỗ trợ / Sóng Âm (ZERO dash) =====
  buildFaction({
    id: 'amluat', n: 'Âm Luật Cung', element: 'Âm Ba', roleTag: 'Hỗ trợ / Sóng Âm', archetype: 'bard_support',
    sprite: 'hero_phuong_vu', weaponSprite: 'weapon_amluat',
    c: '#ff80ab', d: 'Cổ Cầm bắn sóng âm nảy bật, khúc nhạc an thần giải trừ & tăng công tổ đội', rng: 1, basicRange: 365,
    baseStats: { baseHP: 162, baseMP: 140, baseAtk: 11, baseSkillAtk: 20, baseDef: 8, critRate: 9, critDmg: 158, moveSpeed: 166, attackSpeed: 1.08, armorPen: 0.10, lifeSteal: 0.03, dmgReduction: 0.06, attackRange: 365 },
    statGrowth: { hp: 22, mp: 19, atk: 2.5, skillAtk: 3.8, def: 1.15 },
    statRatings: { dmg: 66, surv: 83, cc: 87, mob: 58 },
    visualSignature: { motion: 'zither_strum', coreColor: '#ffe082', rimColor: '#f06292', particleColor: '#ff80ab', particleShape: 'note', audioStyle: 'music', glyph: '音' },
    skills: [
      { role: 'chain_bounce', mechanic: 'chain_bounce', n: 'Cầm Âm Cộng Hưởng', c: 11, cd: 2.5, t: 'bolt', d: 2.05, chainCount: 4, range: 560, aimType: 'line', width: 38, desc: 'Gảy đàn bắn nốt nhạc nảy cộng hưởng qua 4 kẻ địch.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Mê Hồn Thất Huyền Khúc', c: 20, cd: 7.2, t: 'aoe', r: 185, d: 1.75, dotDmg: 0.65, dotDur: 5.0, s: 4.3, range: 460, aimType: 'circle', aoeRadius: 185, desc: 'Mở trường âm 5s làm mê loạn, chậm bước & tổn thương thần hồn địch.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Sóng Âm Chấn Tán', c: 18, cd: 6.5, t: 'aoe', r: 175, d: 1.9, pullDir: 'out', knockback: 105, range: 240, aimType: 'self_aoe', aoeRadius: 175, desc: 'Gảy mạnh dây đàn tạo sóng âm đẩy lùi toàn bộ kẻ địch áp sát.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Thập Diện Mai Phục Khúc', c: 26, cd: 8.5, t: 'fan', d: 2.05, fanCount: 7, range: 500, aimType: 'cone', width: 1.2, desc: 'Gảy liên thanh phóng 7 đạo sát âm sắc bén càn quét.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Thanh Tâm Phổ Thiện Chú', c: 26, cd: 11.0, t: 'heal', d: 145, range: 250, aimType: 'self_aoe', aoeRadius: 250, selfHealPct: 0.33, fullGuard: true, cleanse: true, partyBuffPct: 0.24, desc: 'Khúc nhạc an thần hồi máu lớn, giải debuff & tăng +24% công cho tổ đội.' },
      { role: 'ultimate', mechanic: 'chain_bounce', n: 'Phượng Cầu Hoàng · Tuyệt Hưởng', c: 48, cd: 19.5, t: 'aoe', r: 270, d: 3.65, chainCount: 6, s: 4.0, range: 580, aimType: 'circle', aoeRadius: 270, selfHealPct: 0.20, desc: 'Vòng cộng hưởng khổng lồ chấn nát thần hồn 6 mục tiêu & hồi phục đồng minh.' },
    ],
    passives: [
      { n: 'Ngũ Âm Cộng Hưởng', desc: '+20 Nội Công & +65 Nội Năng', bonuses: { skillAtk: 20, mp: 65 } },
      { n: 'Cầm Tâm Tự Tại', desc: '+18 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 18, crit: 6 } },
    ],
  }),

  // ===== 17. U MINH QUỶ CỐC — Quỷ Đạo / Triệu Hồn (ZERO dash) =====
  buildFaction({
    id: 'quycoc', n: 'U Minh Quỷ Cốc', element: 'Quỷ Đạo', roleTag: 'Quỷ Đạo / Triệu Hồn', archetype: 'necromancer',
    sprite: 'hero_huyen_anh', weaponSprite: 'weapon_quycoc',
    c: '#1de9b6', d: 'Triệu hồi oan hồn chiến đấu, xiềng xích câu hồn kéo giật & quỷ hỏa hút máu', rng: 1, basicRange: 330,
    baseStats: { baseHP: 164, baseMP: 126, baseAtk: 13, baseSkillAtk: 23, baseDef: 8, critRate: 11, critDmg: 170, moveSpeed: 158, attackSpeed: 1.02, armorPen: 0.16, lifeSteal: 0.09, dmgReduction: 0.05, attackRange: 330 },
    statGrowth: { hp: 22, mp: 17, atk: 2.8, skillAtk: 4.4, def: 1.1 },
    statRatings: { dmg: 87, surv: 71, cc: 83, mob: 49 },
    visualSignature: { motion: 'chain_whip', coreColor: '#a7ffeb', rimColor: '#00695c', particleColor: '#1de9b6', particleShape: 'ghost_flame', audioStyle: 'ghost', glyph: '鬼' },
    skills: [
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Quỷ Hỏa Phệ Tâm', c: 11, cd: 2.4, t: 'bolt', d: 2.25, range: 520, aimType: 'line', width: 34, stackTag: 'soul', stackApply: 2, lifesteal: 0.14, desc: 'Phóng quỷ hỏa xanh gắn 2 tầng Oan Hồn & hút máu.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Câu Hồn Tỏa Liên', c: 20, cd: 7.2, t: 'aoe', r: 185, d: 2.15, s: 4.2, pullDir: 'in', range: 440, aimType: 'circle', aoeRadius: 185, desc: 'Xiềng xích âm ti trồi lên kéo giật và trói chặt linh hồn địch.' },
      { role: 'summon_unit', mechanic: 'summon_unit', n: 'Bách Quỷ Triệu Hồn', c: 26, cd: 12.5, t: 'aoe', r: 155, d: 1.6, range: 340, aimType: 'circle', aoeRadius: 155, summonType: 'wraith', summonName: 'U Minh Quỷ Tướng', summonDur: 15.0, summonPower: 1.4, desc: 'Triệu hồi U Minh Quỷ Tướng tự động truy kích hút hồn kẻ địch suốt 15s!' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Dẫn Hồn Bạo Phá', c: 24, cd: 7.0, t: 'aoe', r: 205, d: 2.4, range: 480, aimType: 'circle', aoeRadius: 205, stackTag: 'soul', stackDetonate: true, lifesteal: 0.22, desc: 'Kích nổ toàn bộ ấn Oan Hồn gây sát thương âm ti & hồi sinh lực!' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Hấp Hồn Quỷ Khải', c: 28, cd: 13.5, t: 'buff', d: 8.5, range: 150, aimType: 'self_aoe', aoeRadius: 150, shieldPct: 0.30, shieldDur: 6.5, reflectPct: 0.35, fullGuard: true, desc: 'Khoác giáp quỷ hỏa hấp thụ 30% HP & thiêu đốt kẻ tấn công.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Hoàng Tuyền Quỷ Môn Khai', c: 50, cd: 21.0, t: 'aoe', r: 265, d: 4.15, dotDmg: 1.15, dotDur: 5.5, s: 4.0, range: 560, aimType: 'circle', aoeRadius: 265, lifesteal: 0.26, desc: 'Mở Quỷ Môn Quan triệu hồi biển quỷ hỏa thiêu đốt & hút hồn 5.5s.' },
    ],
    passives: [
      { n: 'Âm Hồn Bất Diệt', desc: '+20 Nội Công & +140 Sinh Lực', bonuses: { skillAtk: 20, hp: 140 } },
      { n: 'U Minh Quỷ Bộ', desc: '+16 Tốc Độ & +7% Bạo Kích', bonuses: { spd: 16, crit: 7 } },
    ],
  }),

  // ===== 18. LONG TỘC HUYẾT MẠCH — Đấu Sĩ / Long Huyết (ZERO dash) =====
  buildFaction({
    id: 'longtoc', n: 'Long Tộc Huyết Mạch', element: 'Long Uy', roleTag: 'Đấu Sĩ / Long Huyết', archetype: 'dragon_juggernaut',
    sprite: 'hero_xich_diem', weaponSprite: 'weapon_longtoc',
    c: '#ff9100', d: 'Thân thể Chân Long công thủ toàn diện, hơi thở rồng thiêu đốt & Long Uy áp chế', rng: 0, basicRange: 160, basicAimType: 'cone',
    baseStats: { baseHP: 230, baseMP: 96, baseAtk: 23, baseSkillAtk: 20, baseDef: 15, critRate: 11, critDmg: 175, moveSpeed: 154, attackSpeed: 0.96, armorPen: 0.20, lifeSteal: 0.05, dmgReduction: 0.14, attackRange: 160 },
    statGrowth: { hp: 33, mp: 12, atk: 4.4, skillAtk: 3.9, def: 2.0 },
    statRatings: { dmg: 90, surv: 93, cc: 77, mob: 43 },
    visualSignature: { motion: 'dragon_claw', coreColor: '#fff176', rimColor: '#dd2c00', particleColor: '#ff9100', particleShape: 'dragon_scale', audioStyle: 'dragon', glyph: '龍' },
    skills: [
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Hoàng Kim Long Trảo', c: 12, cd: 2.8, t: 'aoe', r: 170, d: 2.65, range: 190, aimType: 'cone', width: 1.4, armorBreakDur: 4.5, desc: 'Xé toạc không khí bằng long trảo vàng-đỏ giảm giáp địch.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Chân Long Uy Áp', c: 20, cd: 7.5, t: 'aoe', r: 195, d: 2.25, s: 4.2, pullDir: 'in', tauntRadius: 240, range: 360, aimType: 'self_aoe', aoeRadius: 195, desc: 'Phóng Long Uy áp chế kéo địch quỳ gối & làm chậm nặng.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Viêm Long Thổ Tức', c: 26, cd: 7.5, t: 'fan', d: 2.45, fanCount: 7, range: 440, aimType: 'cone', width: 1.2, desc: 'Phun hơi thở rồng vàng-đỏ thiêu rụi toàn bộ mục tiêu trước mặt.' },
      { role: 'single_burst', mechanic: 'single_burst', n: 'Long Phá Càn Khôn', c: 24, cd: 6.8, t: 'aoe', r: 115, d: 3.7, range: 210, aimType: 'line', width: 56, armorPenBonus: 0.30, knockback: 90, desc: 'Húc trực diện bằng long lực nghiền nát giáp và hất văng kẻ địch.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Long Lân Hộ Thể', c: 30, cd: 14.0, t: 'buff', d: 10.0, range: 150, aimType: 'self_aoe', aoeRadius: 150, shieldPct: 0.36, shieldDur: 7.0, reflectPct: 0.35, fullGuard: true, selfHealPct: 0.18, desc: 'Bộc phát vảy rồng hoàng kim chắn 36% HP, hồi máu & phản long diễm.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Cửu Long Phần Thiên Nộ', c: 52, cd: 22.0, t: 'aoe', r: 280, d: 4.75, dotDmg: 1.15, dotDur: 5.0, s: 3.8, range: 540, aimType: 'circle', aoeRadius: 280, desc: 'Cự Long hoàng kim gầm vang nổ tung biển lửa long diễm kéo dài 5s.' },
    ],
    passives: [
      { n: 'Chân Long Huyết Mạch', desc: '+23 Công Vật Lý & +220 Sinh Lực', bonuses: { atk: 23, hp: 220 } },
      { n: 'Long Lân Cương Giáp', desc: '+18 Phòng Thủ', bonuses: { def: 18 } },
    ],
  }),

  // ===== 19. THIÊN CƠ CÁC — Trận Sư / Bẫy Trận (ZERO dash) =====
  buildFaction({
    id: 'thienco', n: 'Thiên Cơ Các', element: 'Trận Pháp', roleTag: 'Trận Sư / Bẫy Trận', archetype: 'trapper_strategist',
    sprite: 'hero_co_phong', weaponSprite: 'weapon_thienco',
    c: '#4dd0e1', d: 'Kỳ Môn Độn Giáp gài liên hoàn bẫy trận đồ & kích nổ đồng loạt', rng: 1, basicRange: 350,
    baseStats: { baseHP: 156, baseMP: 136, baseAtk: 13, baseSkillAtk: 24, baseDef: 9, critRate: 12, critDmg: 172, moveSpeed: 158, attackSpeed: 1.02, armorPen: 0.18, lifeSteal: 0.01, dmgReduction: 0.06, attackRange: 350 },
    statGrowth: { hp: 21, mp: 18, atk: 2.7, skillAtk: 4.5, def: 1.25 },
    statRatings: { dmg: 88, surv: 66, cc: 92, mob: 52 },
    visualSignature: { motion: 'array_seal', coreColor: '#e0f7fa', rimColor: '#00838f', particleColor: '#ffd54f', particleShape: 'bagua_rune', audioStyle: 'array', glyph: '陣' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Kỳ Môn Phù Tiễn', c: 11, cd: 2.4, t: 'bolt', d: 2.35, range: 560, aimType: 'line', width: 34, stackTag: 'seal', stackApply: 1, desc: 'Bắn phù ấn kỳ môn xuyên mục tiêu và khắc Kỳ Môn Ấn.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Cửu Cung Khốn Long Trận', c: 20, cd: 6.8, t: 'aoe', r: 180, d: 2.25, s: 4.5, range: 470, aimType: 'circle', aoeRadius: 180, trapDur: 16, trapRadius: 145, stackTag: 'seal', stackApply: 2, desc: 'Đặt bẫy đại trận Cửu Cung ẩn mình, địch bước vào bị trói 4.5s & nổ phù quang.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Địa Lôi Kỳ Môn Ấn', c: 18, cd: 5.5, t: 'aoe', r: 145, d: 2.75, range: 450, aimType: 'circle', aoeRadius: 145, trapDur: 18, trapRadius: 115, desc: 'Cài phù nổ dưới mặt đất chờ kẻ địch tiến vào kích bạo.' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Liên Hoàn Bạo Trận', c: 26, cd: 8.0, t: 'aoe', r: 230, d: 2.75, range: 520, aimType: 'circle', aoeRadius: 230, stackTag: 'seal', stackDetonate: true, desc: 'Kích nổ đồng loạt mọi Kỳ Môn Ấn & vòng trận đồ gây sát thương liên hoàn!' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Thiên Cơ Tụ Linh Trận', c: 28, cd: 13.0, t: 'heal', d: 120, range: 200, aimType: 'self_aoe', aoeRadius: 200, selfHealPct: 0.26, fullGuard: true, partyBuffPct: 0.18, desc: 'Mở trận tụ linh hồi sinh lực, nạp Cương Khí & tăng công tổ đội.' },
      { role: 'ultimate', mechanic: 'ground_zone_dot', n: 'Kỳ Môn Độn Giáp · Tru Tiên Trận', c: 50, cd: 21.0, t: 'aoe', r: 275, d: 4.45, dotDmg: 1.25, dotDur: 5.5, s: 4.2, range: 620, aimType: 'circle', aoeRadius: 275, stackTag: 'seal', stackDetonate: true, desc: 'Đại trận Tru Tiên bao phủ 5.5s nổ tung vạn đạo phù quang!' },
    ],
    passives: [
      { n: 'Thiên Cơ Thần Toán', desc: '+22 Nội Công & +9% Bạo Kích', bonuses: { skillAtk: 22, crit: 9 } },
      { n: 'Độn Giáp Hộ Thân', desc: '+55 Nội Năng & +13 Phòng Thủ', bonuses: { mp: 55, def: 13 } },
    ],
  }),

  // ===== 20. CỔ THƯ VIỆN (NHO TU) — Nho Tu / Phong Ấn (ZERO dash) =====
  buildFaction({
    id: 'cothuvien', n: 'Cổ Thư Viện (Nho Tu)', element: 'Văn Khí', roleTag: 'Nho Tu / Phong Ấn', archetype: 'scholar_control',
    sprite: 'hero_thanh_van', weaponSprite: 'weapon_cothuvien',
    c: '#ffe082', d: 'Bút lông viết thánh ngôn phong ấn, mặc hải bẫy mực & Hạo Nhiên Chính Khí', rng: 1, basicRange: 355,
    baseStats: { baseHP: 160, baseMP: 138, baseAtk: 12, baseSkillAtk: 24, baseDef: 9, critRate: 11, critDmg: 170, moveSpeed: 156, attackSpeed: 1.00, armorPen: 0.18, lifeSteal: 0.02, dmgReduction: 0.07, attackRange: 355 },
    statGrowth: { hp: 22, mp: 18, atk: 2.6, skillAtk: 4.5, def: 1.2 },
    statRatings: { dmg: 83, surv: 70, cc: 91, mob: 46 },
    visualSignature: { motion: 'brush_stroke', coreColor: '#fffde7', rimColor: '#f57f17', particleColor: '#ffe082', particleShape: 'calligraphy', audioStyle: 'brush', glyph: '道' },
    skills: [
      { role: 'line_pierce', mechanic: 'line_pierce', n: 'Nhất Bút Định Càn Khôn', c: 11, cd: 2.5, t: 'bolt', d: 2.55, range: 560, aimType: 'line', width: 38, desc: 'Vung bút lông viết chữ "Trảm" phát sáng xuyên thủng hàng địch.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Ngôn Xuất Pháp Tùy · Trấn', c: 20, cd: 7.2, t: 'aoe', r: 175, d: 2.05, dotDmg: 0.75, dotDur: 4.5, s: 4.6, range: 460, aimType: 'circle', aoeRadius: 175, desc: 'Viết chữ "Trấn" khổng lồ trên không đè chặt địch trong 4.6s.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Mặc Hải Phù Trận', c: 19, cd: 7.0, t: 'aoe', r: 165, d: 2.15, s: 4.0, range: 440, aimType: 'circle', aoeRadius: 165, trapDur: 14, trapRadius: 130, desc: 'Vẩy mực đặt bẫy phù thư dưới chân, địch bước vào bị phong ấn.' },
      { role: 'cone_cleave', mechanic: 'cone_cleave', n: 'Vạn Tự Kim Văn', c: 26, cd: 8.2, t: 'fan', d: 2.25, fanCount: 7, range: 495, aimType: 'cone', width: 1.15, desc: 'Vẽ 7 đạo kim tự thư pháp oanh tạc phía trước.' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Hạo Nhiên Chính Khí', c: 28, cd: 12.5, t: 'buff', d: 10.0, range: 210, aimType: 'self_aoe', aoeRadius: 210, fullGuard: true, selfHealPct: 0.24, cleanse: true, partyBuffPct: 0.22, desc: 'Bùng phát Hạo Nhiên Chính Khí thanh tẩy tà khí & tăng +22% công tổ đội.' },
      { role: 'ultimate', mechanic: 'single_burst', n: 'Văn Khúc Giáng Thế · Phá Thiên', c: 50, cd: 20.5, t: 'aoe', r: 265, d: 4.65, s: 3.8, range: 600, aimType: 'circle', aoeRadius: 265, armorPenBonus: 0.30, desc: 'Thánh ngôn kim tự & Long Mặc từ trời giáng xuống nghiền nát tà ma.' },
    ],
    passives: [
      { n: 'Hạo Nhiên Văn Khí', desc: '+23 Nội Công & +60 Nội Năng', bonuses: { skillAtk: 23, mp: 60 } },
      { n: 'Quân Tử Bất Khuất', desc: '+140 Sinh Lực & +12 Phòng Thủ', bonuses: { hp: 140, def: 12 } },
    ],
  }),

  // ===== 21. HỖN ĐỘN CỔ PHÁI — Pháp sư / Trọng Lực (ZERO dash) =====
  buildFaction({
    id: 'hondon', n: 'Hỗn Độn Cổ Phái', element: 'Hỗn Nguyên', roleTag: 'Pháp sư / Trọng Lực', archetype: 'void_gravity',
    sprite: 'hero_u_lan', weaponSprite: 'weapon_hondon',
    c: '#ce93d8', d: 'Hố đen trọng lực kéo gom kẻ địch, phản trọng lực & khai thiên tích địa', rng: 1, basicRange: 345,
    baseStats: { baseHP: 176, baseMP: 132, baseAtk: 17, baseSkillAtk: 25, baseDef: 11, critRate: 12, critDmg: 180, moveSpeed: 150, attackSpeed: 0.94, armorPen: 0.24, lifeSteal: 0.05, dmgReduction: 0.09, attackRange: 345 },
    statGrowth: { hp: 25, mp: 17, atk: 3.5, skillAtk: 4.7, def: 1.45 },
    statRatings: { dmg: 92, surv: 79, cc: 90, mob: 41 },
    visualSignature: { motion: 'chaos_vortex', coreColor: '#ffd54f', rimColor: '#6a1b9a', particleColor: '#b0bec5', particleShape: 'chaos_orb', audioStyle: 'void', glyph: '混' },
    skills: [
      { role: 'single_burst', mechanic: 'single_burst', n: 'Hỗn Độn Phá Hư', c: 13, cd: 2.9, t: 'bolt', d: 2.85, range: 540, aimType: 'line', width: 40, armorPenBonus: 0.28, desc: 'Phóng cầu năng lượng hỗn nguyên xé không gian xuyên giáp.' },
      { role: 'pull_or_knockback', mechanic: 'pull_or_knockback', n: 'Trọng Lực Hắc Động', c: 22, cd: 7.5, t: 'aoe', r: 195, d: 2.35, s: 4.5, pullDir: 'in', range: 470, aimType: 'circle', aoeRadius: 195, desc: 'Tạo hố đen trọng lực kéo hút chặt toàn bộ kẻ địch vào tâm!' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Hỗn Nguyên Thái Cực Trận', c: 24, cd: 8.8, t: 'aoe', r: 205, d: 2.1, dotDmg: 1.0, dotDur: 5.5, s: 3.0, range: 440, aimType: 'circle', aoeRadius: 205, desc: 'Mở trường hỗn nguyên nghiền ép liên tục trong 5.5 giây.' },
      { role: 'chain_bounce', mechanic: 'chain_bounce', n: 'Ngũ Hành Hỗn Loạn', c: 28, cd: 8.2, t: 'aoe', r: 235, d: 2.85, chainCount: 5, range: 490, aimType: 'circle', aoeRadius: 235, desc: 'Giải phóng năm quả cầu ngũ hành nảy bật phá hủy 5 mục tiêu.' },
      { role: 'shield_reflect', mechanic: 'shield_reflect', n: 'Hỗn Độn Kim Thân', c: 28, cd: 14.0, t: 'buff', d: 8.5, range: 165, aimType: 'self_aoe', aoeRadius: 165, shieldPct: 0.32, shieldDur: 6.5, reflectPct: 0.35, selfHealPct: 0.20, fullGuard: true, desc: 'Nuốt chửng linh khí hóa khiên hỗn nguyên 32% HP & hồi máu.' },
      { role: 'ultimate', mechanic: 'pull_or_knockback', n: 'Khai Thiên Tích Địa · Hỗn Độn Kiếp', c: 54, cd: 23.0, t: 'aoe', r: 285, d: 5.05, s: 4.5, pullDir: 'in', range: 600, aimType: 'circle', aoeRadius: 285, armorPenBonus: 0.35, desc: 'Siêu hố đen hỗn nguyên hút chặt toàn vùng rồi bổ rìu khai thiên nổ tung!' },
    ],
    passives: [
      { n: 'Hỗn Độn Thanh Liên', desc: '+18 Công Vật Lý, +18 Nội Công & +170 Sinh Lực', bonuses: { atk: 18, skillAtk: 18, hp: 170 } },
      { n: 'Đạo Nguyên Pháp Nhãn', desc: '+8% Bạo Kích & +50 Nội Năng', bonuses: { crit: 8, mp: 50 } },
    ],
  }),

  // ===== 22. DƯỢC VƯƠNG CỐC — Đan Sư / Trị Liệu (ZERO dash) =====
  buildFaction({
    id: 'duocvuong', n: 'Dược Vương Cốc (Đan Võ Song Tu)', element: 'Dược Hỏa', roleTag: 'Đan Sư / Trị Liệu', archetype: 'alchemist_healer',
    sprite: 'hero_linh_dao', weaponSprite: 'weapon_duocvuong',
    c: '#26c6da', d: 'Đan Hỏa song sắc vừa luyện đốt kẻ địch vừa tạo mưa cam lộ cứu sinh lực tối đa', rng: 1, basicRange: 340,
    baseStats: { baseHP: 184, baseMP: 146, baseAtk: 11, baseSkillAtk: 19, baseDef: 10, critRate: 7, critDmg: 152, moveSpeed: 156, attackSpeed: 1.00, armorPen: 0.08, lifeSteal: 0.05, dmgReduction: 0.08, attackRange: 340 },
    statGrowth: { hp: 26, mp: 19, atk: 2.5, skillAtk: 3.6, def: 1.4 },
    statRatings: { dmg: 60, surv: 95, cc: 73, mob: 45 },
    visualSignature: { motion: 'alchemy_flame', coreColor: '#ffab40', rimColor: '#00acc1', particleColor: '#69f0ae', particleShape: 'pill_fire', audioStyle: 'alchemy', glyph: '丹' },
    skills: [
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Thanh Liên Đan Hỏa', c: 11, cd: 2.5, t: 'bolt', d: 2.05, range: 540, aimType: 'line', width: 36, stackTag: 'alchemy', stackApply: 2, desc: 'Phóng Đan Hỏa xanh-cam gắn 2 tầng Đan Hỏa thiêu đốt.' },
      { role: 'trap_place', mechanic: 'trap_place', n: 'Luyện Đan Hỏa Lô Trận', c: 20, cd: 7.0, t: 'aoe', r: 170, d: 1.9, s: 3.8, range: 440, aimType: 'circle', aoeRadius: 170, trapDur: 13, trapRadius: 130, stackTag: 'alchemy', stackApply: 2, desc: 'Đặt bẫy Đan Lô úp giam kẻ địch & nung chảy giáp phòng ngự.' },
      { role: 'ground_zone_dot', mechanic: 'ground_zone_dot', n: 'Dược Lô Dẫn Hỏa', c: 22, cd: 8.5, t: 'aoe', r: 185, d: 1.75, dotDmg: 0.85, dotDur: 5.5, range: 430, aimType: 'circle', aoeRadius: 185, desc: 'Rải lửa luyện đan xanh-cam kéo dài 5.5s thiêu đốt vùng rộng.' },
      { role: 'stack_detonate', mechanic: 'stack_detonate', n: 'Vạn Hỏa Luyện Thân', c: 26, cd: 8.0, t: 'fan', d: 1.95, fanCount: 7, range: 480, aimType: 'cone', width: 1.15, stackTag: 'alchemy', stackDetonate: true, desc: 'Phóng 7 luồng đan hỏa song sắc & kích nổ toàn bộ tầng Đan Hỏa!' },
      { role: 'heal_cleanse_buff', mechanic: 'heal_cleanse_buff', n: 'Cam Lộ Linh Dịch Vũ', c: 26, cd: 10.0, t: 'heal', d: 175, range: 260, aimType: 'self_aoe', aoeRadius: 260, selfHealPct: 0.42, fullGuard: true, cleanse: true, partyBuffPct: 0.22, desc: 'Gọi mưa linh dịch hồi 42% sinh lực cực đại, giải độc & tăng công tổ đội!' },
      { role: 'ultimate', mechanic: 'heal_cleanse_buff', n: 'Cửu Chuyển Thần Đan Hỏa Kiếp', c: 48, cd: 19.5, t: 'aoe', r: 265, d: 3.5, range: 580, aimType: 'circle', aoeRadius: 265, selfHealPct: 0.34, cleanse: true, stackTag: 'alchemy', stackDetonate: true, desc: 'Bùng nổ Cửu Chuyển Thần Đan vừa kích nổ thiêu địch vừa đại hồi phục đồng minh.' },
    ],
    passives: [
      { n: 'Dược Vương Thánh Thể', desc: '+200 Sinh Lực & +70 Nội Năng', bonuses: { hp: 200, mp: 70 } },
      { n: 'Đan Hỏa Luyện Tâm', desc: '+18 Nội Công & +13 Phòng Thủ', bonuses: { skillAtk: 18, def: 13 } },
    ],
  }),
];

export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));

export function getFactionByIndex(idx = 0) {
  return FACTIONS[idx] || FACTIONS[0];
}
