// 23 Unique Cultivation Factions (6 Upgraded Legacy Souls + 17 Brand-New Factions)
// Each Faction has:
// - Unique Nano Banana emblem (`emblem`) & representative weapon (`weaponSprite`)
// - Distinct Element, Visual Signature (`visualSignature`: motion, multi-layer colors, particleShape, audioStyle)
// - 6 Active Skills (Opener, Control, Dash, Barrage, Support/Buff, Grand Ultimate) + 2 Passive Skills

function makeSkill(factionId, slotIdx, role, cfg) {
  const iconByRole = {
    opener: 'skicon_slash',
    control: 'skicon_bind',
    dash: 'skicon_dash',
    barrage: 'skicon_barrage',
    support: 'skicon_shield',
    ultimate: 'skicon_ultimate',
  };
  return {
    id: `${factionId}_s${slotIdx + 1}`,
    factionId,
    slotIdx,
    slotRole: role,
    kind: 'active',
    icon: cfg.icon || iconByRole[role] || 'skicon_slash',
    n: cfg.n,
    c: cfg.c,
    cd: cfg.cd,
    t: cfg.t,
    r: cfg.r || 150,
    d: cfg.d || 2.0,
    s: cfg.s || 0,
    range: cfg.range || 320,
    aimType: cfg.aimType || 'line',
    width: cfg.width || 40,
    aoeRadius: cfg.aoeRadius || cfg.r || 140,
    rangeLabel: cfg.rangeLabel || `Tầm ${cfg.range || 320}px`,
    ultimate: role === 'ultimate',
    lifesteal: cfg.lifesteal || 0,
    selfHealPct: cfg.selfHealPct || 0,
    fullGuard: !!cfg.fullGuard,
    dotDmg: cfg.dotDmg || 0,
    knockback: cfg.knockback || 0,
    dashDist: cfg.dashDist || 0,
    fanCount: cfg.fanCount || 5,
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
    icon: 'skicon_passive',
    n: cfg.n,
    desc: cfg.desc,
    bonuses: cfg.bonuses || {},
  };
}

function buildFaction(def) {
  const activeSkills = def.skills.map((s, idx) => makeSkill(def.id, idx, s.role, s));
  const passives = def.passives.map((p, idx) => makePassive(def.id, idx, p));
  return {
    id: def.id,
    n: def.n,
    element: def.element,
    sprite: def.sprite || 'hero_thanh_van',
    emblem: `faction_${def.id}`,
    weaponSprite: def.weaponSprite,
    c: def.c,
    d: def.d,
    rng: def.rng ? 1 : 0,
    basicRange: def.basicRange || 220,
    basicAimType: def.basicAimType || 'line',
    basicWidth: def.basicWidth || 32,
    basicRangeLabel: def.basicRangeLabel || `Tầm trung (${def.basicRange || 220}px)`,
    visualSignature: def.visualSignature,
    sk: activeSkills,
    passives,
  };
}

export const FACTIONS = [
  // ===== 6 LEGACY FACTIONS (Indices 0..5 — 100% Backwards-Compatible!) =====
  buildFaction({
    id: 'lamnganthao', n: 'Lam Ngân Thảo', element: 'Mộc', sprite: 'hero_lamnganthao', weaponSprite: 'weapon_lamnganthao',
    c: '#69f0ae', d: 'Khống chế dây leo, hút sinh lực & hồi phục bền bỉ', rng: 0, basicRange: 210,
    visualSignature: { motion: 'whip_lash', coreColor: '#b9f6ca', rimColor: '#00c853', particleColor: '#69f0ae', particleShape: 'leaf', audioStyle: 'nature', glyph: '藤' },
    skills: [
      { role: 'opener', n: 'Lam Ngân Quất Roi', c: 12, cd: 3.2, t: 'bolt', d: 2.2, range: 360, aimType: 'line', width: 36, desc: 'Quất roi dây leo xanh ngọc xuyên thẳng mục tiêu.' },
      { role: 'control', n: 'Triền Nhiễu', c: 16, cd: 5.5, t: 'aoe', r: 135, d: 1.5, s: 3.5, range: 340, aimType: 'circle', aoeRadius: 135, desc: 'Trói chân kẻ địch trong vòng dây leo gai.' },
      { role: 'dash', n: 'Đằng Ảnh Lướt Gió', c: 18, cd: 6.0, t: 'dash', d: 1.8, dashDist: 220, range: 220, aimType: 'line', width: 52, desc: 'Bắn dây leo kéo thân lướt nhanh để lại lá xanh.' },
      { role: 'barrage', n: 'Lam Ngân Cuồng Vũ', c: 28, cd: 8.5, t: 'aoe', r: 195, d: 2.6, range: 210, aimType: 'self_aoe', aoeRadius: 195, lifesteal: 0.18, desc: 'Dây leo bùng nổ quét sạch xung quanh và hút máu.' },
      { role: 'support', n: 'Sinh Mệnh Hồi Phục', c: 30, cd: 12.0, t: 'heal', d: 110, range: 150, aimType: 'self_aoe', aoeRadius: 150, selfHealPct: 0.28, fullGuard: true, desc: 'Hồi phục sinh lực lớn và nạp đầy Cương Khí.' },
      { role: 'ultimate', n: 'Lam Ngân Hoàng Tuyệt Vực', c: 48, cd: 18.0, t: 'aoe', r: 230, d: 3.9, s: 4.0, range: 540, aimType: 'circle', aoeRadius: 230, lifesteal: 0.22, desc: 'Triệu hồi rừng Lam Ngân Hoàng nghiền nát cả vùng.' },
    ],
    passives: [
      { n: 'Sinh Cơ Bất Tuyệt', desc: '+140 Sinh Lực tối đa & +8 Phòng Thủ', bonuses: { hp: 140, def: 8 } },
      { n: 'Mộc Linh Tụ Khí', desc: '+15 Nội Công & +30 Nội Năng', bonuses: { skillAtk: 15, mp: 30 } },
    ],
  }),
  buildFaction({
    id: 'haothienchuy', n: 'Hạo Thiên Chùy', element: 'Lực/Thổ', sprite: 'hero_haothienchuy', weaponSprite: 'weapon_haothienchuy',
    c: '#cfd8dc', d: 'Cận chiến phá giáp cực mạnh, chấn động đại địa', rng: 0, basicRange: 125, basicAimType: 'cone',
    visualSignature: { motion: 'hammer_slam', coreColor: '#ffe082', rimColor: '#546e7a', particleColor: '#ffab40', particleShape: 'rock_shard', audioStyle: 'heavy', glyph: '錘' },
    skills: [
      { role: 'opener', n: 'Đại Lực Chấn', c: 14, cd: 3.6, t: 'aoe', r: 165, d: 2.6, range: 165, aimType: 'cone', width: 1.35, desc: 'Vung đại chùy hắc kim đập nát giáp địch phía trước.' },
      { role: 'control', n: 'Địa Chấn Hạo Thiên', c: 22, cd: 7.5, t: 'aoe', r: 160, d: 2.8, s: 3.2, range: 300, aimType: 'circle', aoeRadius: 160, desc: 'Đập nứt mặt đất làm choáng chậm kẻ địch.' },
      { role: 'dash', n: 'Phá Quân Xung Phong', c: 20, cd: 6.5, t: 'dash', d: 2.3, dashDist: 210, range: 210, aimType: 'line', width: 64, knockback: 55, desc: 'Lao thẳng mang theo trọng lực hất văng kẻ địch.' },
      { role: 'barrage', n: 'Loạn Phi Phong Chùy', c: 30, cd: 9.0, t: 'aoe', r: 205, d: 3.1, range: 205, aimType: 'self_aoe', aoeRadius: 205, desc: 'Xoay chùy liên hoàn tạo cơn lốc chấn động.' },
      { role: 'support', n: 'Hạo Thiên Chi Nộ', c: 34, cd: 15.0, t: 'buff', d: 9, range: 120, aimType: 'self_aoe', aoeRadius: 120, fullGuard: true, desc: 'Cuồng hóa tăng công ×2.2 và nạp đầy Cương Khí.' },
      { role: 'ultimate', n: 'Đại Tu Di Chùy', c: 50, cd: 19.0, t: 'aoe', r: 240, d: 4.5, s: 3.5, range: 380, aimType: 'circle', aoeRadius: 240, desc: 'Huyễn hóa cự chùy khổng lồ giáng từ trời xuống.' },
    ],
    passives: [
      { n: 'Cự Lực Phá Giáp', desc: '+18 Công Vật Lý & +10 Phòng Thủ', bonuses: { atk: 18, def: 10 } },
      { n: 'Hạo Thiên Cốt Cách', desc: '+180 Sinh Lực tối đa', bonuses: { hp: 180 } },
    ],
  }),
  buildFaction({
    id: 'hoaphuonghoang', n: 'Hỏa Phượng Hoàng', element: 'Hỏa', sprite: 'hero_hoaphuonghoang', weaponSprite: 'weapon_hoaphuonghoang',
    c: '#ff7043', d: 'Tầm xa thiêu đốt rực lửa, bùng nổ diện rộng', rng: 1, basicRange: 360,
    visualSignature: { motion: 'wing_cast', coreColor: '#fff176', rimColor: '#ff3d00', particleColor: '#ff7043', particleShape: 'feather', audioStyle: 'fire', glyph: '鳳' },
    skills: [
      { role: 'opener', n: 'Phượng Hỏa Cầu', c: 14, cd: 3.4, t: 'bolt', d: 3.0, range: 580, aimType: 'line', width: 34, desc: 'Bắn cầu lửa phượng hoàng thiêu đốt tầm xa.' },
      { role: 'control', n: 'Hỏa Ngục Phượng Vực', c: 22, cd: 7.2, t: 'aoe', r: 155, d: 2.3, s: 2.8, range: 420, aimType: 'circle', aoeRadius: 155, desc: 'Tạo vòng hỏa ngục thiêu đốt và giữ chân địch.' },
      { role: 'dash', n: 'Sí Dực Hỏa Lưu', c: 20, cd: 6.2, t: 'dash', d: 2.2, dashDist: 250, range: 250, aimType: 'line', width: 58, desc: 'Tung cánh lửa lướt nhanh để lại vệt lông phượng rực cháy.' },
      { role: 'barrage', n: 'Liệt Diễm Phần Thiên', c: 28, cd: 8.5, t: 'fan', d: 1.9, fanCount: 7, range: 460, aimType: 'cone', width: 1.1, desc: 'Bắn 7 luồng lửa phượng hoàng tỏa rộng.' },
      { role: 'support', n: 'Phượng Hoàng Niết Bàn', c: 34, cd: 14.5, t: 'heal', d: 120, range: 165, aimType: 'self_aoe', aoeRadius: 165, selfHealPct: 0.30, fullGuard: true, desc: 'Tái sinh trong lửa phượng, hồi máu lớn & nổ lửa.' },
      { role: 'ultimate', n: 'Phượng Hoàng Xuyên Vân Kiếp', c: 50, cd: 18.0, t: 'aoe', r: 250, d: 4.3, range: 640, aimType: 'circle', aoeRadius: 250, desc: 'Hỏa phượng khổng lồ giáng lâm thiêu rụi toàn vùng.' },
    ],
    passives: [
      { n: 'Phượng Hỏa Huyết Mạch', desc: '+20 Nội Công & +6% Bạo Kích', bonuses: { skillAtk: 20, crit: 6 } },
      { n: 'Niết Bàn Linh Dực', desc: '+18 Tốc Độ & +45 Nội Năng', bonuses: { spd: 18, mp: 45 } },
    ],
  }),
  buildFaction({
    id: 'thatsatkiem', n: 'Thất Sát Kiếm', element: 'Kim', sprite: 'hero_thanh_van', weaponSprite: 'weapon_thatsatkiem',
    c: '#80deea', d: 'Kiếm khí bạch kim sắc bén, xuyên phá cực hạn', rng: 1, basicRange: 320,
    visualSignature: { motion: 'sword_slash', coreColor: '#ffffff', rimColor: '#00b0ff', particleColor: '#80deea', particleShape: 'sword_petal', audioStyle: 'blade', glyph: '劍' },
    skills: [
      { role: 'opener', n: 'Kiếm Khí Trảm', c: 14, cd: 3.1, t: 'bolt', d: 3.1, range: 620, aimType: 'line', width: 32, desc: 'Chém ra một đạo kiếm khí bạch kim xuyên thấu.' },
      { role: 'control', n: 'Trấn Hồn Kiếm Trận', c: 20, cd: 7.0, t: 'aoe', r: 150, d: 2.2, s: 3.0, range: 420, aimType: 'circle', aoeRadius: 150, desc: 'Cắm kiếm ảnh xuống đất giam hãm địch.' },
      { role: 'dash', n: 'Nhất Kiếm Lưu Quang', c: 18, cd: 5.5, t: 'dash', d: 2.5, dashDist: 260, range: 260, aimType: 'line', width: 46, desc: 'Hóa kiếm quang chém xuyên qua hàng ngũ địch.' },
      { role: 'barrage', n: 'Vạn Kiếm Quy Tông', c: 28, cd: 8.5, t: 'fan', d: 2.0, fanCount: 7, range: 490, aimType: 'cone', width: 1.05, desc: 'Phóng mưa kiếm khí càn quét phía trước.' },
      { role: 'support', n: 'Kiếm Ý Hộ Thân', c: 32, cd: 14.0, t: 'buff', d: 9, range: 130, aimType: 'self_aoe', aoeRadius: 130, fullGuard: true, desc: 'Tăng sát thương kiếm khí ×2.2 & hộ thể.' },
      { role: 'ultimate', n: 'Thất Sát Chân Thân', c: 48, cd: 18.0, t: 'aoe', r: 245, d: 4.4, range: 660, aimType: 'circle', aoeRadius: 245, desc: 'Thiên kiếm khổng lồ giáng xuống chẻ đôi chiến trường.' },
    ],
    passives: [
      { n: 'Thất Sát Kiếm Tâm', desc: '+16 Công Vật Lý & +8% Bạo Kích', bonuses: { atk: 16, crit: 8 } },
      { n: 'Ngự Kiếm Thanh Phong', desc: '+16 Tốc Độ & +14 Nội Công', bonuses: { spd: 16, skillAtk: 14 } },
    ],
  }),
  buildFaction({
    id: 'uminhlinhmieu', n: 'U Minh Linh Miêu', element: 'Ám', sprite: 'hero_u_lan', weaponSprite: 'weapon_uminhlinhmieu',
    c: '#ba68c8', d: 'Thích khách bóng tối, tốc độ cực cao & hút máu', rng: 0, basicRange: 130, basicAimType: 'cone',
    visualSignature: { motion: 'claw_flurry', coreColor: '#ea80fc', rimColor: '#4a148c', particleColor: '#ba68c8', particleShape: 'claw', audioStyle: 'shadow', glyph: '影' },
    skills: [
      { role: 'opener', n: 'U Minh Đột Kích', c: 12, cd: 3.0, t: 'aoe', r: 135, d: 2.5, range: 260, aimType: 'circle', aoeRadius: 135, lifesteal: 0.18, desc: 'Chém song trảo bóng tối hút sinh lực địch.' },
      { role: 'control', n: 'Mê Hồn Ám Ảnh', c: 18, cd: 6.5, t: 'aoe', r: 145, d: 2.0, s: 3.5, range: 320, aimType: 'circle', aoeRadius: 145, desc: 'Phóng sương ám ảnh làm chậm và suy yếu kẻ địch.' },
      { role: 'dash', n: 'Thuấn Ảnh Miêu Bộ', c: 16, cd: 4.8, t: 'dash', d: 2.4, dashDist: 280, range: 280, aimType: 'line', width: 52, desc: 'Lướt chớp nhoáng để lại 3 tàn ảnh mèo đen.' },
      { role: 'barrage', n: 'U Minh Bách Trảo', c: 26, cd: 8.0, t: 'aoe', r: 185, d: 3.0, range: 185, aimType: 'self_aoe', aoeRadius: 185, lifesteal: 0.22, desc: 'Loạn trảo bóng tối xé nát kẻ địch xung quanh.' },
      { role: 'support', n: 'Ảnh Hóa Tiềm Hành', c: 28, cd: 13.0, t: 'buff', d: 8, range: 120, aimType: 'self_aoe', aoeRadius: 120, selfHealPct: 0.20, desc: 'Ẩn vào bóng tối tăng bạo phát ×2.25.' },
      { role: 'ultimate', n: 'U Minh Trảm Ảnh Sát', c: 46, cd: 17.0, t: 'aoe', r: 235, d: 4.2, range: 480, aimType: 'circle', aoeRadius: 235, lifesteal: 0.25, desc: 'Vạn đạo ám trảo giao cắt kết liễu mục tiêu.' },
    ],
    passives: [
      { n: 'Ám Ảnh Thân Pháp', desc: '+26 Tốc Độ & +10% Bạo Kích', bonuses: { spd: 26, crit: 10 } },
      { n: 'Thệ Hồn Miêu Trảo', desc: '+15 Công Vật Lý', bonuses: { atk: 15 } },
    ],
  }),
  buildFaction({
    id: 'cuubaoluuly', n: 'Cửu Bảo Lưu Ly Tháp', element: 'Quang', sprite: 'hero_linh_dao', weaponSprite: 'weapon_cuubaoluuly',
    c: '#ffd54f', d: 'Thánh quang trận pháp, hồi phục & tăng cường toàn diện', rng: 1, basicRange: 340,
    visualSignature: { motion: 'pagoda_halo', coreColor: '#ffffff', rimColor: '#ffd740', particleColor: '#80deea', particleShape: 'prism', audioStyle: 'holy', glyph: '塔' },
    skills: [
      { role: 'opener', n: 'Lưu Ly Thánh Quang', c: 12, cd: 3.3, t: 'bolt', d: 2.6, range: 540, aimType: 'line', width: 34, desc: 'Phóng tia cầu vồng bảy sắc xuyên thấu tà ma.' },
      { role: 'control', n: 'Thất Bảo Giam Cầm', c: 20, cd: 7.0, t: 'aoe', r: 160, d: 2.1, s: 3.8, range: 420, aimType: 'circle', aoeRadius: 160, desc: 'Trận pháp Lưu Ly khóa chặt hành động kẻ địch.' },
      { role: 'dash', n: 'Quang Ảnh Dịch Chuyển', c: 18, cd: 6.0, t: 'dash', d: 1.9, dashDist: 230, range: 230, aimType: 'line', width: 54, desc: 'Lướt theo tia thánh quang để lại vòng cầu vồng.' },
      { role: 'barrage', n: 'Cửu Thải Quang Vũ', c: 28, cd: 8.5, t: 'fan', d: 1.85, fanCount: 7, range: 460, aimType: 'cone', width: 1.15, desc: 'Phóng 7 luồng quang mang thất sắc càn quét.' },
      { role: 'support', n: 'Cửu Bảo Chuyển Thế', c: 30, cd: 12.0, t: 'heal', d: 135, range: 190, aimType: 'self_aoe', aoeRadius: 190, selfHealPct: 0.35, fullGuard: true, desc: 'Bảo tháp tỏa sáng hồi đầy Cương Khí & sinh lực lớn.' },
      { role: 'ultimate', n: 'Cửu Bảo Thần Quang Trận', c: 48, cd: 18.0, t: 'aoe', r: 255, d: 4.1, range: 580, aimType: 'circle', aoeRadius: 255, selfHealPct: 0.22, desc: 'Huyễn hóa bảo tháp 9 tầng giáng thần quang toàn vùng.' },
    ],
    passives: [
      { n: 'Lưu Ly Bảo Thể', desc: '+160 Sinh Lực & +14 Phòng Thủ', bonuses: { hp: 160, def: 14 } },
      { n: 'Thất Bảo Linh Tuyền', desc: '+60 Nội Năng & +16 Nội Công', bonuses: { mp: 60, skillAtk: 16 } },
    ],
  }),

  // ===== 17 BRAND-NEW FACTIONS (Indices 6..22 — Total 23 Factions!) =====
  buildFaction({
    id: 'thaicuc', n: 'Thái Cực Đạo Môn', element: 'Âm Dương', sprite: 'hero_co_phong', weaponSprite: 'weapon_thaicuc',
    c: '#e0e0e0', d: 'Trận pháp bát quái trắng-đen xoay chuyển & phản đòn', rng: 1, basicRange: 280,
    visualSignature: { motion: 'taiji_palm', coreColor: '#ffffff', rimColor: '#212121', particleColor: '#cfd8dc', particleShape: 'bagua_rune', audioStyle: 'dao', glyph: '太' },
    skills: [
      { role: 'opener', n: 'Âm Dương Thôi Chưởng', c: 12, cd: 3.2, t: 'bolt', d: 2.7, range: 460, aimType: 'line', width: 42, desc: 'Đẩy ra chưởng khí trắng đen xoắn ốc đẩy lùi địch.' },
      { role: 'control', n: 'Bát Quái Tỏa Linh Trận', c: 20, cd: 7.0, t: 'aoe', r: 170, d: 2.2, s: 4.0, range: 380, aimType: 'circle', aoeRadius: 170, desc: 'Mở đồ hình Bát Quái xoay tròn giam giữ kẻ địch.' },
      { role: 'dash', n: 'Lưỡng Nghi Bộ Pháp', c: 18, cd: 5.8, t: 'dash', d: 2.0, dashDist: 230, range: 230, aimType: 'line', width: 52, desc: 'Chuyển hóa âm dương lướt đi mượt mà không dấu vết.' },
      { role: 'barrage', n: 'Tứ Tượng Kiếm Trận', c: 28, cd: 8.5, t: 'fan', d: 1.95, fanCount: 6, range: 440, aimType: 'cone', width: 1.1, desc: 'Phóng 6 đạo kiếm khí âm dương luân chuyển.' },
      { role: 'support', n: 'Thái Cực Hộ Thể Phản Chấn', c: 30, cd: 13.0, t: 'buff', d: 9, range: 150, aimType: 'self_aoe', aoeRadius: 150, fullGuard: true, selfHealPct: 0.22, desc: 'Lập vòng Thái Cực nạp đầy Cương Khí và tăng công.' },
      { role: 'ultimate', n: 'Vô Cực Sinh Thái Cực', c: 48, cd: 18.0, t: 'aoe', r: 260, d: 4.3, s: 3.5, range: 520, aimType: 'circle', aoeRadius: 260, desc: 'Khổng lồ Thái Cực Đồ xoay chuyển nghiền nát cả vùng.' },
    ],
    passives: [
      { n: 'Âm Dương Điều Hòa', desc: '+120 Sinh Lực, +50 Nội Năng & +12 Phòng Thủ', bonuses: { hp: 120, mp: 50, def: 12 } },
      { n: 'Tá Lực Đả Lực', desc: '+16 Nội Công & +6% Bạo Kích', bonuses: { skillAtk: 16, crit: 6 } },
    ],
  }),
  buildFaction({
    id: 'hanbang', n: 'Hàn Băng Tuyết Cung', element: 'Băng', sprite: 'hero_bang_tuyet', weaponSprite: 'weapon_hanbang',
    c: '#80deea', d: 'Đóng băng diện rộng, bông tuyết & thương băng xanh trắng', rng: 1, basicRange: 330,
    visualSignature: { motion: 'frost_thrust', coreColor: '#e0f7fa', rimColor: '#00acc1', particleColor: '#b3e5fc', particleShape: 'snowflake', audioStyle: 'ice', glyph: '冰' },
    skills: [
      { role: 'opener', n: 'Hàn Băng Thương Kích', c: 13, cd: 3.2, t: 'bolt', d: 2.8, s: 2.0, range: 520, aimType: 'line', width: 34, desc: 'Phóng mũi thương băng xuyên thấu và làm chậm địch.' },
      { role: 'control', n: 'Băng Trụ Phong Ấn', c: 20, cd: 6.8, t: 'aoe', r: 165, d: 2.3, s: 4.5, range: 430, aimType: 'circle', aoeRadius: 165, desc: 'Trồi lên rừng băng trụ đóng băng toàn bộ kẻ địch.' },
      { role: 'dash', n: 'Tuyết Vũ Lưu Phong', c: 18, cd: 5.8, t: 'dash', d: 2.1, dashDist: 245, range: 245, aimType: 'line', width: 52, desc: 'Hóa cơn gió tuyết lướt đi để lại hoa tuyết sắc lạnh.' },
      { role: 'barrage', n: 'Bạo Tuyết Liên Thiên', c: 28, cd: 8.5, t: 'aoe', r: 220, d: 2.9, s: 3.0, range: 460, aimType: 'circle', aoeRadius: 220, desc: 'Gọi cơn bão tuyết dày đặc trút xuống diện rộng.' },
      { role: 'support', n: 'Hàn Băng Ngọc Giáp', c: 30, cd: 13.5, t: 'buff', d: 9, range: 140, aimType: 'self_aoe', aoeRadius: 140, fullGuard: true, desc: 'Khoác băng giáp tinh thể đầy Cương Khí & tăng công.' },
      { role: 'ultimate', n: 'Tuyệt Đối Linh Độ · Băng Phong', c: 48, cd: 18.0, t: 'aoe', r: 265, d: 4.35, s: 5.0, range: 580, aimType: 'circle', aoeRadius: 265, desc: 'Đóng băng không gian với hoa tuyết khổng lồ bùng nổ.' },
    ],
    passives: [
      { n: 'Băng Tâm Ngọc Cốt', desc: '+18 Nội Công & +10 Phòng Thủ', bonuses: { skillAtk: 18, def: 10 } },
      { n: 'Hàn Sương Hộ Thể', desc: '+130 Sinh Lực & +40 Nội Năng', bonuses: { hp: 130, mp: 40 } },
    ],
  }),
  buildFaction({
    id: 'cuutieuloi', n: 'Cửu Tiêu Lôi Điện', element: 'Lôi', sprite: 'hero_thanh_van', weaponSprite: 'weapon_cuutieuloi',
    c: '#b388ff', d: 'Tốc độ chớp giật, tia sét lam-tím phân nhánh liên hoàn', rng: 1, basicRange: 340,
    visualSignature: { motion: 'thunder_snap', coreColor: '#ffffff', rimColor: '#7c4dff', particleColor: '#40c4ff', particleShape: 'spark', audioStyle: 'thunder', glyph: '雷' },
    skills: [
      { role: 'opener', n: 'Lôi Quang Điện Thiểm', c: 13, cd: 2.9, t: 'bolt', d: 2.9, range: 560, aimType: 'line', width: 32, desc: 'Bắn tia sét phân nhánh lam-tím tốc độ chớp giật.' },
      { role: 'control', n: 'Lôi Ngục Tỏa Liên', c: 22, cd: 7.0, t: 'aoe', r: 160, d: 2.4, s: 3.5, range: 440, aimType: 'circle', aoeRadius: 160, desc: 'Dựng lồng sét tê liệt kẻ địch trong phạm vi.' },
      { role: 'dash', n: 'Hóa Lôi Thuấn Di', c: 18, cd: 4.9, t: 'dash', d: 2.6, dashDist: 290, range: 290, aimType: 'line', width: 54, desc: 'Biến thành tia chớp lướt xuyên qua chiến trường.' },
      { role: 'barrage', n: 'Liên Hoàn Thiên Lôi', c: 30, cd: 8.2, t: 'fan', d: 2.1, fanCount: 6, range: 500, aimType: 'cone', width: 1.05, desc: 'Phóng 6 chuỗi sét phân nhánh giật liên hoàn.' },
      { role: 'support', n: 'Lôi Thần Giáng Thể', c: 32, cd: 14.0, t: 'buff', d: 8.5, range: 130, aimType: 'self_aoe', aoeRadius: 130, fullGuard: true, desc: 'Bao bọc lôi điện quanh thân, tăng mạnh sát thương.' },
      { role: 'ultimate', n: 'Cửu Tiêu Thần Lôi Kiếp', c: 50, cd: 18.0, t: 'aoe', r: 260, d: 4.5, s: 3.5, range: 620, aimType: 'circle', aoeRadius: 260, desc: 'Cột thiên lôi khổng lồ giáng xuống hủy diệt cả vùng.' },
    ],
    passives: [
      { n: 'Lôi Điện Thần Tốc', desc: '+24 Tốc Độ & +8% Bạo Kích', bonuses: { spd: 24, crit: 8 } },
      { n: 'Cửu Tiêu Lôi Tâm', desc: '+20 Nội Công', bonuses: { skillAtk: 20 } },
    ],
  }),
  buildFaction({
    id: 'vandoc', n: 'Vạn Độc Giáo', element: 'Độc', sprite: 'hero_u_lan', weaponSprite: 'weapon_vandoc',
    c: '#76ff03', d: 'Độc vụ tím lục, triệu hồi cổ trùng & rút máu liên tục', rng: 1, basicRange: 310,
    visualSignature: { motion: 'poison_cast', coreColor: '#ccff90', rimColor: '#6a1b9a', particleColor: '#76ff03', particleShape: 'poison_drop', audioStyle: 'poison', glyph: '毒' },
    skills: [
      { role: 'opener', n: 'Bích Độc Tiễn', c: 12, cd: 3.1, t: 'bolt', d: 2.6, s: 2.5, range: 500, aimType: 'line', width: 32, desc: 'Bắn mũi độc châm tím lục ăn mòn phòng ngự.' },
      { role: 'control', n: 'Vạn Độc Lưới Cổ', c: 20, cd: 6.8, t: 'aoe', r: 170, d: 2.3, s: 4.2, range: 420, aimType: 'circle', aoeRadius: 170, desc: 'Rải lưới độc & cổ trùng giữ chân kẻ địch.' },
      { role: 'dash', n: 'Độc Vụ Ẩn Thân', c: 18, cd: 5.8, t: 'dash', d: 2.0, dashDist: 235, range: 235, aimType: 'line', width: 58, desc: 'Hóa làn sương độc lướt đi đầu độc kẻ cản đường.' },
      { role: 'barrage', n: 'Thiên Cổ Phệ Hồn', c: 28, cd: 8.5, t: 'fan', d: 1.95, fanCount: 7, range: 450, aimType: 'cone', width: 1.15, desc: 'Phóng bầy cổ trùng phát sáng lao xé diện rộng.' },
      { role: 'support', n: 'Dĩ Độc Công Độc', c: 28, cd: 13.0, t: 'heal', d: 105, range: 150, aimType: 'self_aoe', aoeRadius: 150, selfHealPct: 0.25, desc: 'Chuyển hóa độc khí thành sinh lực hồi phục.' },
      { role: 'ultimate', n: 'Vạn Độc Phệ Thiên Chướng', c: 48, cd: 18.0, t: 'aoe', r: 265, d: 4.3, s: 4.5, range: 560, aimType: 'circle', aoeRadius: 265, desc: 'Độc chướng tím lục bao trùm ăn mòn mọi sinh linh.' },
    ],
    passives: [
      { n: 'Bách Độc Bất Xâm', desc: '+150 Sinh Lực & +12 Phòng Thủ', bonuses: { hp: 150, def: 12 } },
      { n: 'Cổ Độc Thấm Xương', desc: '+19 Nội Công', bonuses: { skillAtk: 19 } },
    ],
  }),
  buildFaction({
    id: 'huyetsat', n: 'Huyết Sát Ma Tông', element: 'Huyết', sprite: 'hero_xich_diem', weaponSprite: 'weapon_huyetsat',
    c: '#ff1744', d: 'Huyết đao đỏ thẫm, hút máu mạnh & cuồng hóa mất máu tăng công', rng: 0, basicRange: 145, basicAimType: 'cone',
    visualSignature: { motion: 'blood_cleave', coreColor: '#ff8a80', rimColor: '#b71c1c', particleColor: '#ff1744', particleShape: 'blood_drop', audioStyle: 'blood', glyph: '血' },
    skills: [
      { role: 'opener', n: 'Huyết Đao Trảm', c: 12, cd: 3.0, t: 'aoe', r: 155, d: 2.7, range: 180, aimType: 'cone', width: 1.3, lifesteal: 0.20, desc: 'Chém huyết đao đỏ thẫm hút 20% sát thương thành máu.' },
      { role: 'control', n: 'Huyết Hải Trói Hồn', c: 20, cd: 7.0, t: 'aoe', r: 160, d: 2.3, s: 3.2, range: 340, aimType: 'circle', aoeRadius: 160, lifesteal: 0.18, desc: 'Triệu hồi vũng huyết hải níu chặt bước chân địch.' },
      { role: 'dash', n: 'Huyết Ảnh Cuồng Sát', c: 18, cd: 5.2, t: 'dash', d: 2.6, dashDist: 255, range: 255, aimType: 'line', width: 58, lifesteal: 0.20, desc: 'Lướt hóa huyết quang chém xuyên kẻ địch.' },
      { role: 'barrage', n: 'Huyết Sát Liên Hoàn Đao', c: 28, cd: 8.0, t: 'aoe', r: 205, d: 3.2, range: 205, aimType: 'self_aoe', aoeRadius: 205, lifesteal: 0.25, desc: 'Vung đao huyết sát xoay vòng hút cạn sinh cơ địch.' },
      { role: 'support', n: 'Nhiên Huyết Cuồng Ma', c: 24, cd: 13.0, t: 'buff', d: 9.5, range: 140, aimType: 'self_aoe', aoeRadius: 140, desc: 'Đốt huyết khí cuồng hóa tăng công cực mạnh ×2.35.' },
      { role: 'ultimate', n: 'Tu La Huyết Hải Diệt Thế', c: 48, cd: 18.0, t: 'aoe', r: 255, d: 4.5, range: 460, aimType: 'circle', aoeRadius: 255, lifesteal: 0.30, desc: 'Huyết đao khổng lồ bổ xuống tạo biển máu hồi sinh lực.' },
    ],
    passives: [
      { n: 'Huyết Sát Ma Thể', desc: '+20 Công Vật Lý & +130 Sinh Lực', bonuses: { atk: 20, hp: 130 } },
      { n: 'Cuồng Huyết Bạo Phát', desc: '+9% Bạo Kích', bonuses: { crit: 9 } },
    ],
  }),
  buildFaction({
    id: 'thanhphong', n: 'Thanh Phong Tiêu Dao Phái', element: 'Phong', sprite: 'hero_co_phong', weaponSprite: 'weapon_thanhphong',
    c: '#64ffda', d: 'Quạt ngọc lốc xoáy gió xanh đẩy lùi & cơ động cực cao', rng: 1, basicRange: 340,
    visualSignature: { motion: 'fan_sweep', coreColor: '#e0f2f1', rimColor: '#00bfa5', particleColor: '#64ffda', particleShape: 'wind_blade', audioStyle: 'wind', glyph: '風' },
    skills: [
      { role: 'opener', n: 'Thanh Phong Phiến Nhẫn', c: 11, cd: 2.8, t: 'bolt', d: 2.65, range: 540, aimType: 'line', width: 38, knockback: 45, desc: 'Vẩy quạt ngọc bắn lưỡi gió xanh đẩy lùi địch.' },
      { role: 'control', n: 'Lốc Xoáy Tiêu Dao', c: 20, cd: 6.5, t: 'aoe', r: 165, d: 2.2, s: 3.5, range: 440, aimType: 'circle', aoeRadius: 165, knockback: 60, desc: 'Triệu hồi cột lốc xoáy cuốn tung kẻ địch.' },
      { role: 'dash', n: 'Ngự Phong Thập Lý', c: 15, cd: 4.5, t: 'dash', d: 2.1, dashDist: 300, range: 300, aimType: 'line', width: 54, desc: 'Cưỡi gió lướt siêu xa, cơ động bậc nhất đại lục.' },
      { role: 'barrage', n: 'Cuồng Phong Bạo Vũ', c: 26, cd: 8.0, t: 'fan', d: 1.95, fanCount: 7, range: 480, aimType: 'cone', width: 1.2, desc: 'Vung quạt tạo 7 luồng phong nhận quét sạch trước mặt.' },
      { role: 'support', n: 'Tiêu Dao Phong Thuẫn', c: 28, cd: 12.5, t: 'buff', d: 9, range: 140, aimType: 'self_aoe', aoeRadius: 140, fullGuard: true, desc: 'Gió lốc hộ thân nạp đầy Cương Khí & tăng tốc công.' },
      { role: 'ultimate', n: 'Cửu Thiên Cuồng Phong Trận', c: 46, cd: 17.5, t: 'aoe', r: 260, d: 4.2, s: 3.5, range: 600, aimType: 'circle', aoeRadius: 260, desc: 'Siêu lốc xoáy gió xanh xé toạc cả bầu trời.' },
    ],
    passives: [
      { n: 'Tiêu Dao Thân Pháp', desc: '+28 Tốc Độ & +5% Bạo Kích', bonuses: { spd: 28, crit: 5 } },
      { n: 'Thanh Phong Linh Khí', desc: '+17 Nội Công & +40 Nội Năng', bonuses: { skillAtk: 17, mp: 40 } },
    ],
  }),
  buildFaction({
    id: 'kimcuong', n: 'Kim Cương Tự (Thể Tu)', element: 'Phật Quang', sprite: 'hero_xich_diem', weaponSprite: 'weapon_kimcuong',
    c: '#ffca28', d: 'Kim thân vàng rực bất hoại, Phật chưởng & thiền trượng', rng: 0, basicRange: 135, basicAimType: 'cone',
    visualSignature: { motion: 'buddha_palm', coreColor: '#fff9c4', rimColor: '#ff8f00', particleColor: '#ffd740', particleShape: 'lotus', audioStyle: 'bell', glyph: '佛' },
    skills: [
      { role: 'opener', n: 'Kim Cang Phục Ma Chưởng', c: 13, cd: 3.3, t: 'aoe', r: 160, d: 2.6, range: 175, aimType: 'cone', width: 1.3, desc: 'Đánh ra chưởng ấn Phật quang vàng rực chấn địch.' },
      { role: 'control', n: 'Phật Quang Trấn Yêu', c: 20, cd: 7.0, t: 'aoe', r: 170, d: 2.3, s: 4.0, range: 350, aimType: 'circle', aoeRadius: 170, desc: 'Đài sen kim quang trấn áp khiến tà ma bất động.' },
      { role: 'dash', n: 'La Hán Xung Kích', c: 18, cd: 5.8, t: 'dash', d: 2.4, dashDist: 225, range: 225, aimType: 'line', width: 64, knockback: 65, desc: 'Kim thân lao thẳng húc văng mọi chướng ngại.' },
      { role: 'barrage', n: 'Thập Bát La Hán Trận', c: 28, cd: 8.5, t: 'aoe', r: 215, d: 3.0, range: 215, aimType: 'self_aoe', aoeRadius: 215, desc: 'Chuông vàng vang dội tạo sóng Phật quang liên hoàn.' },
      { role: 'support', n: 'Kim Cương Bất Hoại Thân', c: 30, cd: 13.5, t: 'heal', d: 130, range: 160, aimType: 'self_aoe', aoeRadius: 160, selfHealPct: 0.30, fullGuard: true, desc: 'Bật Kim Thân vàng rực, hồi sinh lực & đầy Cương Khí.' },
      { role: 'ultimate', n: 'Như Lai Thần Chưởng', c: 50, cd: 18.5, t: 'aoe', r: 265, d: 4.5, s: 4.0, range: 480, aimType: 'circle', aoeRadius: 265, desc: 'Bàn tay Phật quang khổng lồ từ trời giáng xuống.' },
    ],
    passives: [
      { n: 'Kim Cang Bất Hoại', desc: '+220 Sinh Lực & +18 Phòng Thủ', bonuses: { hp: 220, def: 18 } },
      { n: 'La Hán Thần Lực', desc: '+16 Công Vật Lý', bonuses: { atk: 16 } },
    ],
  }),
  buildFaction({
    id: 'tinhthan', n: 'Tinh Thần Các', element: 'Tinh Tú', sprite: 'hero_linh_dao', weaponSprite: 'weapon_tinhthan',
    c: '#7986cb', d: 'Triệu hồi sao băng & chòm sao lam-vàng từ trời giáng xuống', rng: 1, basicRange: 370,
    visualSignature: { motion: 'star_invoke', coreColor: '#fff59d', rimColor: '#3949ab', particleColor: '#ffd54f', particleShape: 'star', audioStyle: 'astral', glyph: '星' },
    skills: [
      { role: 'opener', n: 'Tinh Quang Kiếm Tiễn', c: 13, cd: 3.1, t: 'bolt', d: 2.85, range: 600, aimType: 'line', width: 32, desc: 'Phóng ánh sao lam-vàng xuyên qua khoảng cách xa.' },
      { role: 'control', n: 'Bắc Đẩu Tỏa Tinh Trận', c: 22, cd: 7.2, t: 'aoe', r: 170, d: 2.35, s: 3.8, range: 480, aimType: 'circle', aoeRadius: 170, desc: 'Vẽ chòm sao Bắc Đẩu nối tia sáng giam giữ địch.' },
      { role: 'dash', n: 'Tinh Hà Thuấn Bộ', c: 18, cd: 5.5, t: 'dash', d: 2.1, dashDist: 260, range: 260, aimType: 'line', width: 52, desc: 'Lướt xuyên dải ngân hà để lại bụi sao lấp lánh.' },
      { role: 'barrage', n: 'Lưu Tinh Mưa Sao Băng', c: 30, cd: 8.5, t: 'aoe', r: 225, d: 3.15, range: 540, aimType: 'circle', aoeRadius: 225, desc: 'Gọi hàng chục ngôi sao băng lao xuống oanh tạc.' },
      { role: 'support', n: 'Tinh Tú Chiếu Mệnh', c: 30, cd: 14.0, t: 'buff', d: 9.5, range: 150, aimType: 'self_aoe', aoeRadius: 150, fullGuard: true, desc: 'Ánh sao gia hộ tăng bạo phát kỹ năng ×2.25.' },
      { role: 'ultimate', n: 'Cửu Thiên Tinh Hà Trụy Lạc', c: 50, cd: 18.5, t: 'aoe', r: 270, d: 4.45, range: 660, aimType: 'circle', aoeRadius: 270, desc: 'Kéo cả dải ngân hà và thiên thạch giáng xuống.' },
    ],
    passives: [
      { n: 'Tinh Tú Linh Mạch', desc: '+22 Nội Công & +55 Nội Năng', bonuses: { skillAtk: 22, mp: 55 } },
      { n: 'Thiên Tinh Chuẩn Xác', desc: '+8% Bạo Kích', bonuses: { crit: 8 } },
    ],
  }),
  buildFaction({
    id: 'khoiloi', n: 'Khôi Lỗi Môn', element: 'Cơ Quan', sprite: 'hero_huyen_anh', weaponSprite: 'weapon_khoiloi',
    c: '#ffb74d', d: 'Điều khiển con rối cơ quan chiến đấu & bẫy tiễn đồng vàng', rng: 1, basicRange: 320,
    visualSignature: { motion: 'puppet_string', coreColor: '#ffe082', rimColor: '#8d6e63', particleColor: '#ffb74d', particleShape: 'gear', audioStyle: 'mech', glyph: '機' },
    skills: [
      { role: 'opener', n: 'Cơ Quan Liên Tiễn', c: 12, cd: 3.0, t: 'bolt', d: 2.75, range: 520, aimType: 'line', width: 32, desc: 'Bắn nỏ cơ quan đồng vàng tốc độ cao.' },
      { role: 'control', n: 'Bẫy Cơ Quan Bánh Răng', c: 20, cd: 6.8, t: 'aoe', r: 165, d: 2.4, s: 3.8, range: 400, aimType: 'circle', aoeRadius: 165, desc: 'Đặt bẫy bánh răng đồng khóa chân và nghiền địch.' },
      { role: 'dash', n: 'Thế Thân Khôi Lỗi', c: 18, cd: 5.5, t: 'dash', d: 2.2, dashDist: 250, range: 250, aimType: 'line', width: 54, desc: 'Lướt nhanh để lại con rối tự phát nổ phía sau.' },
      { role: 'barrage', n: 'Bách Tiễn Cơ Quan Hộp', c: 28, cd: 8.5, t: 'fan', d: 2.0, fanCount: 8, range: 470, aimType: 'cone', width: 1.15, desc: 'Mở hộp cơ quan bắn 8 loạt mũi tên đồng vàng.' },
      { role: 'support', n: 'Kim Giáp Khôi Lỗi Hộ Vệ', c: 30, cd: 13.5, t: 'buff', d: 9, range: 145, aimType: 'self_aoe', aoeRadius: 145, fullGuard: true, desc: 'Triệu hồi vòng giáp cơ quan bảo vệ & tăng công.' },
      { role: 'ultimate', n: 'Thiên Công Cự Lỗi Tự Bạo', c: 48, cd: 18.0, t: 'aoe', r: 255, d: 4.4, range: 520, aimType: 'circle', aoeRadius: 255, desc: 'Thả cự khôi lỗi đồng vàng nổ tung toàn chiến trường.' },
    ],
    passives: [
      { n: 'Cơ Quan Tinh Xảo', desc: '+15 Công Vật Lý, +15 Nội Công & +10 Phòng Thủ', bonuses: { atk: 15, skillAtk: 15, def: 10 } },
      { n: 'Bánh Răng Linh Động', desc: '+15 Tốc Độ', bonuses: { spd: 15 } },
    ],
  }),
  buildFaction({
    id: 'nguthu', n: 'Ngự Thú Tông', element: 'Thú Hồn', sprite: 'hero_phuong_vu', weaponSprite: 'weapon_nguthu',
    c: '#ffab40', d: 'Triệu hồi hư ảnh mãnh thú lao xé & hợp thể cường hóa', rng: 0, basicRange: 170, basicAimType: 'cone',
    visualSignature: { motion: 'beast_roar', coreColor: '#ffe082', rimColor: '#e65100', particleColor: '#ffab40', particleShape: 'beast_fang', audioStyle: 'beast', glyph: '獸' },
    skills: [
      { role: 'opener', n: 'Bạch Hổ Phác Kích', c: 13, cd: 3.1, t: 'bolt', d: 2.8, range: 420, aimType: 'line', width: 44, desc: 'Phóng hư ảnh Bạch Hổ lao thẳng cắn xé mục tiêu.' },
      { role: 'control', n: 'Bách Thú Uy Áp', c: 20, cd: 7.0, t: 'aoe', r: 175, d: 2.2, s: 3.8, range: 360, aimType: 'circle', aoeRadius: 175, desc: 'Tiếng gầm thú vương chấn nhiếp làm chậm kẻ địch.' },
      { role: 'dash', n: 'Thiên Lang Tật Bôn', c: 17, cd: 5.2, t: 'dash', d: 2.45, dashDist: 270, range: 270, aimType: 'line', width: 58, desc: 'Hợp thể bóng sói hoang lao xé cực nhanh.' },
      { role: 'barrage', n: 'Vạn Thú Bôn Đằng', c: 28, cd: 8.5, t: 'fan', d: 2.05, fanCount: 6, range: 450, aimType: 'cone', width: 1.15, desc: 'Triệu hồi đàn hư ảnh mãnh thú càn quét phía trước.' },
      { role: 'support', n: 'Thú Hồn Hợp Thể', c: 32, cd: 14.0, t: 'buff', d: 10, range: 140, aimType: 'self_aoe', aoeRadius: 140, fullGuard: true, selfHealPct: 0.20, desc: 'Hợp thể cùng Thú Hồn tăng mạnh công thủ.' },
      { role: 'ultimate', n: 'Thái Cổ Thú Vương Giáng Lâm', c: 50, cd: 18.5, t: 'aoe', r: 260, d: 4.45, range: 520, aimType: 'circle', aoeRadius: 260, desc: 'Hư ảnh Thú Vương khổng lồ nghiền nát cả vùng.' },
    ],
    passives: [
      { n: 'Man Thú Chi Lực', desc: '+18 Công Vật Lý & +160 Sinh Lực', bonuses: { atk: 18, hp: 160 } },
      { n: 'Linh Thú Đồng Hành', desc: '+18 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 18, crit: 6 } },
    ],
  }),
  buildFaction({
    id: 'amluat', n: 'Âm Luật Cung', element: 'Âm Ba', sprite: 'hero_phuong_vu', weaponSprite: 'weapon_amluat',
    c: '#ff80ab', d: 'Đàn Cổ Cầm bắn sóng âm nốt nhạc & vòng cộng hưởng vàng-hồng', rng: 1, basicRange: 360,
    visualSignature: { motion: 'zither_strum', coreColor: '#ffe082', rimColor: '#f06292', particleColor: '#ff80ab', particleShape: 'note', audioStyle: 'music', glyph: '音' },
    skills: [
      { role: 'opener', n: 'Cầm Âm Phá Khí', c: 12, cd: 3.0, t: 'bolt', d: 2.75, range: 560, aimType: 'line', width: 38, desc: 'Gảy dây đàn bắn sóng âm hình nốt nhạc vàng-hồng.' },
      { role: 'control', n: 'Mê Hồn Thất Huyền Khúc', c: 20, cd: 6.8, t: 'aoe', r: 175, d: 2.25, s: 4.0, range: 450, aimType: 'circle', aoeRadius: 175, desc: 'Vòng cộng hưởng âm ba làm mê loạn kẻ địch.' },
      { role: 'dash', n: 'Nghê Thường Vũ Bộ', c: 17, cd: 5.4, t: 'dash', d: 2.0, dashDist: 250, range: 250, aimType: 'line', width: 52, desc: 'Múa lướt nhẹ nhàng để lại chuỗi nốt nhạc bay lơ lửng.' },
      { role: 'barrage', n: 'Thập Diện Mai Phục Khúc', c: 28, cd: 8.5, t: 'fan', d: 2.0, fanCount: 7, range: 500, aimType: 'cone', width: 1.2, desc: 'Gảy liên thanh phóng 7 đạo sát âm càn quét.' },
      { role: 'support', n: 'Thanh Tâm Phổ Thiện Chú', c: 30, cd: 12.5, t: 'heal', d: 125, range: 190, aimType: 'self_aoe', aoeRadius: 190, selfHealPct: 0.30, fullGuard: true, desc: 'Khúc nhạc an thần hồi máu lớn và thanh tẩy suy yếu.' },
      { role: 'ultimate', n: 'Phượng Cầu Hoàng · Tuyệt Hưởng', c: 48, cd: 18.0, t: 'aoe', r: 265, d: 4.35, range: 580, aimType: 'circle', aoeRadius: 265, desc: 'Vòng cộng hưởng khổng lồ vang vọng chấn nát thần hồn.' },
    ],
    passives: [
      { n: 'Ngũ Âm Cộng Hưởng', desc: '+20 Nội Công & +55 Nội Năng', bonuses: { skillAtk: 20, mp: 55 } },
      { n: 'Cầm Tâm Tự Tại', desc: '+16 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 16, crit: 6 } },
    ],
  }),
  buildFaction({
    id: 'quycoc', n: 'U Minh Quỷ Cốc', element: 'Quỷ Đạo', sprite: 'hero_huyen_anh', weaponSprite: 'weapon_quycoc',
    c: '#1de9b6', d: 'Triệu hồi quỷ hỏa xanh ma mị & xiềng xích câu hồn', rng: 1, basicRange: 330,
    visualSignature: { motion: 'chain_whip', coreColor: '#a7ffeb', rimColor: '#00695c', particleColor: '#1de9b6', particleShape: 'ghost_flame', audioStyle: 'ghost', glyph: '鬼' },
    skills: [
      { role: 'opener', n: 'Quỷ Hỏa Phệ Tâm', c: 13, cd: 3.1, t: 'bolt', d: 2.8, range: 520, aimType: 'line', width: 34, desc: 'Phóng ngọn quỷ hỏa xanh ma mị thiêu đốt linh hồn.' },
      { role: 'control', n: 'Câu Hồn Tỏa Liên', c: 20, cd: 6.8, t: 'aoe', r: 170, d: 2.35, s: 4.2, range: 430, aimType: 'circle', aoeRadius: 170, desc: 'Xiềng xích âm ti trồi lên trói chặt linh hồn địch.' },
      { role: 'dash', n: 'Quỷ Ảnh Xuyên Hư', c: 18, cd: 5.3, t: 'dash', d: 2.25, dashDist: 265, range: 265, aimType: 'line', width: 52, desc: 'Hóa tàn hồn xanh lướt đi xuyên qua kẻ địch.' },
      { role: 'barrage', n: 'Bách Quỷ Dạ Hành', c: 28, cd: 8.5, t: 'fan', d: 2.0, fanCount: 7, range: 480, aimType: 'cone', width: 1.15, desc: 'Triệu hồi 7 luồng quỷ hỏa truy kích diện rộng.' },
      { role: 'support', n: 'Hấp Hồn Quỷ Khải', c: 30, cd: 13.5, t: 'buff', d: 9, range: 150, aimType: 'self_aoe', aoeRadius: 150, fullGuard: true, lifesteal: 0.2, desc: 'Khoác giáp quỷ hỏa tăng công & nạp Cương Khí.' },
      { role: 'ultimate', n: 'Hoàng Tuyền Quỷ Môn Khai', c: 48, cd: 18.0, t: 'aoe', r: 260, d: 4.4, s: 4.0, range: 560, aimType: 'circle', aoeRadius: 260, lifesteal: 0.22, desc: 'Mở Quỷ Môn Quan triệu hồi biển quỷ hỏa câu hồn.' },
    ],
    passives: [
      { n: 'Âm Hồn Bất Diệt', desc: '+19 Nội Công & +130 Sinh Lực', bonuses: { skillAtk: 19, hp: 130 } },
      { n: 'U Minh Quỷ Bộ', desc: '+18 Tốc Độ & +6% Bạo Kích', bonuses: { spd: 18, crit: 6 } },
    ],
  }),
  buildFaction({
    id: 'longtoc', n: 'Long Tộc Huyết Mạch', element: 'Long Uy', sprite: 'hero_xich_diem', weaponSprite: 'weapon_longtoc',
    c: '#ff9100', d: 'Long trảo & hơi thở rồng vàng-đỏ áp chế diện rộng', rng: 0, basicRange: 165, basicAimType: 'cone',
    visualSignature: { motion: 'dragon_claw', coreColor: '#fff176', rimColor: '#dd2c00', particleColor: '#ff9100', particleShape: 'dragon_scale', audioStyle: 'dragon', glyph: '龍' },
    skills: [
      { role: 'opener', n: 'Hoàng Kim Long Trảo', c: 14, cd: 3.2, t: 'aoe', r: 170, d: 2.85, range: 195, aimType: 'cone', width: 1.35, desc: 'Xé toạc không khí bằng long trảo vàng-đỏ rực cháy.' },
      { role: 'control', n: 'Chân Long Uy Áp', c: 22, cd: 7.2, t: 'aoe', r: 185, d: 2.4, s: 4.0, range: 380, aimType: 'circle', aoeRadius: 185, desc: 'Phóng Long Uy áp chế khiến kẻ địch quỳ gối chậm bước.' },
      { role: 'dash', n: 'Du Long Đằng Vân', c: 18, cd: 5.5, t: 'dash', d: 2.6, dashDist: 270, range: 270, aimType: 'line', width: 64, knockback: 60, desc: 'Hóa rồng vàng lao vút đi hất tung kẻ địch.' },
      { role: 'barrage', n: 'Viêm Long Thổ Tức', c: 30, cd: 8.5, t: 'fan', d: 2.2, fanCount: 7, range: 460, aimType: 'cone', width: 1.15, desc: 'Phun hơi thở rồng vàng-đỏ thiêu rụi phía trước.' },
      { role: 'support', n: 'Long Lân Hộ Thể', c: 32, cd: 14.0, t: 'buff', d: 10, range: 150, aimType: 'self_aoe', aoeRadius: 150, fullGuard: true, selfHealPct: 0.22, desc: 'Bộc phát huyết mạch Long Tộc, đầy Cương Khí & tăng công.' },
      { role: 'ultimate', n: 'Cửu Long Phần Thiên Nộ', c: 52, cd: 19.0, t: 'aoe', r: 275, d: 4.65, s: 3.5, range: 560, aimType: 'circle', aoeRadius: 275, desc: 'Cự Long hoàng kim gầm vang nổ tung cả chiến trường.' },
    ],
    passives: [
      { n: 'Chân Long Huyết Mạch', desc: '+22 Công Vật Lý & +200 Sinh Lực', bonuses: { atk: 22, hp: 200 } },
      { n: 'Long Lân Cương Giáp', desc: '+16 Phòng Thủ', bonuses: { def: 16 } },
    ],
  }),
  buildFaction({
    id: 'thienco', n: 'Thiên Cơ Các', element: 'Trận Pháp', sprite: 'hero_co_phong', weaponSprite: 'weapon_thienco',
    c: '#4dd0e1', d: 'Kỳ môn độn giáp, đặt trận đồ nổ liên hoàn & dịch chuyển ngắn', rng: 1, basicRange: 340,
    visualSignature: { motion: 'array_seal', coreColor: '#e0f7fa', rimColor: '#00838f', particleColor: '#ffd54f', particleShape: 'bagua_rune', audioStyle: 'array', glyph: '陣' },
    skills: [
      { role: 'opener', n: 'Kỳ Môn Phù Tiễn', c: 12, cd: 3.0, t: 'bolt', d: 2.7, range: 550, aimType: 'line', width: 34, desc: 'Bắn phù ấn kỳ môn phát nổ khi chạm mục tiêu.' },
      { role: 'control', n: 'Cửu Cung Khốn Long Trận', c: 22, cd: 7.0, t: 'aoe', r: 180, d: 2.4, s: 4.2, range: 460, aimType: 'circle', aoeRadius: 180, desc: 'Triển khai trận đồ Cửu Cung giam cầm diện rộng.' },
      { role: 'dash', n: 'Độn Giáp Súc Địa', c: 16, cd: 4.8, t: 'dash', d: 2.1, dashDist: 280, range: 280, aimType: 'line', width: 52, desc: 'Dịch chuyển tức thời qua trận pháp không gian.' },
      { role: 'barrage', n: 'Liên Hoàn Bạo Trận', c: 28, cd: 8.5, t: 'aoe', r: 225, d: 3.1, range: 500, aimType: 'circle', aoeRadius: 225, desc: 'Kích nổ 5 vòng trận đồ liên tiếp công kích.' },
      { role: 'support', n: 'Thiên Cơ Tụ Linh Trận', c: 30, cd: 13.0, t: 'heal', d: 115, range: 180, aimType: 'self_aoe', aoeRadius: 180, selfHealPct: 0.26, fullGuard: true, desc: 'Mở trận tụ linh hồi sinh lực & đầy Cương Khí.' },
      { role: 'ultimate', n: 'Kỳ Môn Độn Giáp · Tru Tiên Trận', c: 50, cd: 18.5, t: 'aoe', r: 270, d: 4.5, s: 4.0, range: 620, aimType: 'circle', aoeRadius: 270, desc: 'Đại trận Thiên Cơ bao phủ nổ tung vạn đạo phù quang.' },
    ],
    passives: [
      { n: 'Thiên Cơ Thần Toán', desc: '+20 Nội Công & +8% Bạo Kích', bonuses: { skillAtk: 20, crit: 8 } },
      { n: 'Độn Giáp Hộ Thân', desc: '+50 Nội Năng & +12 Phòng Thủ', bonuses: { mp: 50, def: 12 } },
    ],
  }),
  buildFaction({
    id: 'cothuvien', n: 'Cổ Thư Viện (Nho Tu)', element: 'Văn Khí', sprite: 'hero_thanh_van', weaponSprite: 'weapon_cothuvien',
    c: '#ffe082', d: 'Bút lông vẽ chữ thư pháp phát sáng giữa không trung hóa sát chiêu', rng: 1, basicRange: 350,
    visualSignature: { motion: 'brush_stroke', coreColor: '#fffde7', rimColor: '#f57f17', particleColor: '#ffe082', particleShape: 'calligraphy', audioStyle: 'brush', glyph: '道' },
    skills: [
      { role: 'opener', n: 'Nhất Bút Định Càn Khôn', c: 12, cd: 3.0, t: 'bolt', d: 2.8, range: 560, aimType: 'line', width: 38, desc: 'Vung bút lông viết chữ "Trảm" phát sáng bay tới địch.' },
      { role: 'control', n: 'Ngôn Xuất Pháp Tùy · Trấn', c: 20, cd: 6.8, t: 'aoe', r: 170, d: 2.35, s: 4.2, range: 450, aimType: 'circle', aoeRadius: 170, desc: 'Viết chữ "Trấn" khổng lồ trên không đè chặt địch.' },
      { role: 'dash', n: 'Mặc Vũ Phi Hoa', c: 17, cd: 5.4, t: 'dash', d: 2.1, dashDist: 250, range: 250, aimType: 'line', width: 52, desc: 'Lướt đi theo nét bút mực vàng để lại thi văn phát sáng.' },
      { role: 'barrage', n: 'Vạn Tự Kim Văn', c: 28, cd: 8.5, t: 'fan', d: 2.05, fanCount: 7, range: 490, aimType: 'cone', width: 1.15, desc: 'Vẽ 7 đạo kim tự thư pháp oanh tạc phía trước.' },
      { role: 'support', n: 'Hạo Nhiên Chính Khí', c: 30, cd: 13.0, t: 'buff', d: 10, range: 160, aimType: 'self_aoe', aoeRadius: 160, fullGuard: true, selfHealPct: 0.24, desc: 'Bùng phát Hạo Nhiên Chính Khí tăng công & hộ thể.' },
      { role: 'ultimate', n: 'Thiên Hạ Văn Chương · Phá Thiên', c: 48, cd: 18.0, t: 'aoe', r: 265, d: 4.45, s: 3.5, range: 600, aimType: 'circle', aoeRadius: 265, desc: 'Thánh ngôn kim tự từ trời giáng xuống nghiền nát tà ma.' },
    ],
    passives: [
      { n: 'Hạo Nhiên Văn Khí', desc: '+21 Nội Công & +55 Nội Năng', bonuses: { skillAtk: 21, mp: 55 } },
      { n: 'Quân Tử Bất Khuất', desc: '+130 Sinh Lực & +10 Phòng Thủ', bonuses: { hp: 130, def: 10 } },
    ],
  }),
  buildFaction({
    id: 'hondon', n: 'Hỗn Độn Cổ Phái', element: 'Hỗn Nguyên', sprite: 'hero_u_lan', weaponSprite: 'weapon_hondon',
    c: '#ce93d8', d: 'Sóng năng lượng đa sắc xám-tím-vàng nuốt chửng & trọng lực', rng: 1, basicRange: 340,
    visualSignature: { motion: 'chaos_vortex', coreColor: '#ffd54f', rimColor: '#6a1b9a', particleColor: '#b0bec5', particleShape: 'chaos_orb', audioStyle: 'void', glyph: '混' },
    skills: [
      { role: 'opener', n: 'Hỗn Độn Linh Cầu', c: 14, cd: 3.2, t: 'bolt', d: 2.95, range: 540, aimType: 'line', width: 40, desc: 'Phóng cầu năng lượng hỗn nguyên đa sắc xé không gian.' },
      { role: 'control', n: 'Trọng Lực Hắc Động', c: 22, cd: 7.2, t: 'aoe', r: 185, d: 2.5, s: 4.5, range: 460, aimType: 'circle', aoeRadius: 185, desc: 'Tạo hố đen trọng lực hút chặt và nghiền nát địch.' },
      { role: 'dash', n: 'Hư Không Độn Ảnh', c: 18, cd: 5.5, t: 'dash', d: 2.35, dashDist: 265, range: 265, aimType: 'line', width: 58, desc: 'Xé rách hư không lướt đi trong xoáy tím-vàng.' },
      { role: 'barrage', n: 'Hỗn Nguyên Ba Động', c: 30, cd: 8.5, t: 'aoe', r: 225, d: 3.2, range: 230, aimType: 'self_aoe', aoeRadius: 225, desc: 'Giải phóng sóng năng lượng đa sắc quét sạch xung quanh.' },
      { role: 'support', n: 'Hỗn Độn Thôn Phệ', c: 30, cd: 13.5, t: 'heal', d: 120, range: 165, aimType: 'self_aoe', aoeRadius: 165, selfHealPct: 0.28, fullGuard: true, desc: 'Nuốt chửng linh khí xung quanh hồi máu & Cương Khí.' },
      { role: 'ultimate', n: 'Khai Thiên Tịch Địa · Hỗn Độn Kiếp', c: 52, cd: 19.0, t: 'aoe', r: 280, d: 4.7, s: 4.0, range: 600, aimType: 'circle', aoeRadius: 280, desc: 'Siêu hắc động hỗn nguyên nuốt chửng rồi phát nổ kinh thiên.' },
    ],
    passives: [
      { n: 'Hỗn Độn Nguyên Thai', desc: '+16 Công Vật Lý, +16 Nội Công & +150 Sinh Lực', bonuses: { atk: 16, skillAtk: 16, hp: 150 } },
      { n: 'Hư Không Chi Chủ', desc: '+7% Bạo Kích & +45 Nội Năng', bonuses: { crit: 7, mp: 45 } },
    ],
  }),
  buildFaction({
    id: 'duocvuong', n: 'Dược Vương Cốc (Đan Võ Song Tu)', element: 'Dược Hỏa', sprite: 'hero_linh_dao', weaponSprite: 'weapon_duocvuong',
    c: '#26c6da', d: 'Điều khiển Đan Hỏa xanh-cam thiêu đốt địch & mưa linh dịch trị thương', rng: 1, basicRange: 340,
    visualSignature: { motion: 'alchemy_flame', coreColor: '#ffab40', rimColor: '#00acc1', particleColor: '#69f0ae', particleShape: 'pill_fire', audioStyle: 'alchemy', glyph: '丹' },
    skills: [
      { role: 'opener', n: 'Thanh Liên Đan Hỏa', c: 12, cd: 3.0, t: 'bolt', d: 2.75, range: 540, aimType: 'line', width: 36, desc: 'Phóng ngọn Đan Hỏa xanh-cam thiêu đốt kẻ địch.' },
      { role: 'control', n: 'Luyện Đan Hỏa Lô Trận', c: 20, cd: 6.8, t: 'aoe', r: 170, d: 2.35, s: 3.5, range: 430, aimType: 'circle', aoeRadius: 170, desc: 'Úp ảo ảnh Đan Lô giam cầm và nung chảy địch.' },
      { role: 'dash', n: 'Dược Hương Phiêu Diêu', c: 17, cd: 5.5, t: 'dash', d: 2.0, dashDist: 245, range: 245, aimType: 'line', width: 54, desc: 'Lướt đi trong làn khói đan hỏa xanh-cam thơm ngát.' },
      { role: 'barrage', n: 'Vạn Hỏa Luyện Thân', c: 28, cd: 8.5, t: 'fan', d: 2.0, fanCount: 7, range: 480, aimType: 'cone', width: 1.15, desc: 'Phóng 7 luồng đan hỏa song sắc thiêu đốt diện rộng.' },
      { role: 'support', n: 'Cam Lộ Linh Dịch Vũ', c: 28, cd: 11.5, t: 'heal', d: 145, range: 200, aimType: 'self_aoe', aoeRadius: 200, selfHealPct: 0.38, fullGuard: true, desc: 'Gọi mưa linh dịch hồi phục sinh lực cực đại.' },
      { role: 'ultimate', n: 'Cửu Chuyển Thần Đan Hỏa Kiếp', c: 48, cd: 18.0, t: 'aoe', r: 260, d: 4.35, range: 580, aimType: 'circle', aoeRadius: 260, selfHealPct: 0.25, desc: 'Bùng nổ Cửu Chuyển Đan Hỏa vừa thiêu địch vừa hồi máu.' },
    ],
    passives: [
      { n: 'Dược Vương Thánh Thể', desc: '+180 Sinh Lực & +60 Nội Năng', bonuses: { hp: 180, mp: 60 } },
      { n: 'Đan Hỏa Luyện Tâm', desc: '+19 Nội Công & +10 Phòng Thủ', bonuses: { skillAtk: 19, def: 10 } },
    ],
  }),
];

export const FACTION_BY_ID = Object.fromEntries(FACTIONS.map((f) => [f.id, f]));

export function getFactionByIndex(idx = 0) {
  return FACTIONS[idx] || FACTIONS[0];
}
