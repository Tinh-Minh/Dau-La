// 48 Brand-New Unique Named NPCs (40 across 10 Lower Realm regions + 8 in Thánh Thiên Giới)
// Every NPC uses a 100% unique Nano Banana sprite, has a distinct Primary + Secondary personality (covering all 24),
// has a unique Hidden Quest with unique rewards, and 28 Hermit/Grandmaster NPCs each hold 1 Unique One-Time Rare Manual (10% chance, permanently locked in WorldGlobalRegistry).

import { REGIONS } from './worldData.js';

function regPos(regionId, dx, dy) {
  const r = REGIONS[regionId] || REGIONS[0];
  return { x: r.x + dx, y: r.y + dy };
}

export const HIDDEN_NPCS = [
  // ===== REGION 0: Thanh Vân Thảo Nguyên (4 NPCs) =====
  {
    id: 'hn_hermit_fisher', nm: 'Lão Ngư Ông Khương Tử', title: 'Ẩn Thế Ngư Ông', regionId: 0,
    ...regPos(0, 1850, 1520), lv: 28, sprite: 'npc_hermit_fisher', c: '#80deea',
    personality: { primary: 'calm', secondary: 'free_spirited' },
    quest: {
      id: 'hq_hermit_fisher', name: 'Cần Câu Không Lưỡi',
      trigger: 'gift', reqTag: 'wine', reqDesc: 'Tặng Lão Ngư Ông 1 bình Rượu ngon hoặc Trà',
      intro: 'Ta ngồi câu bên bờ Thanh Vân ba mươi năm, không câu cá mà câu thiên thời. Có chén rượu ấm không đạo hữu?',
      reward: { gold: 320, xp: 450, title: 'Tri Âm Ngư Ông', itemKind: 'enhance_stone', itemQty: 3 },
    },
    uniqueManual: { id: 'um_tai_cong_fishing', name: 'Thái Công Điếu Long Quyết', type: 'proj', dmgMult: 2.65, range: 390, color: '#4dd0e1', cd: 4.0, desc: 'Phóng linh ti câu long khí, xuyên thấu và kéo sát thương cực mạnh.' },
  },
  {
    id: 'hn_broken_blade', nm: 'Đoạn Kiếm Khách Lục Vô Danh', title: 'Kiếm Khách Gãy Kiếm', regionId: 0,
    ...regPos(0, 2650, 820), lv: 24, sprite: 'npc_broken_blade', c: '#cfd8dc',
    personality: { primary: 'hot_tempered', secondary: 'battle_maniac' },
    quest: {
      id: 'hq_broken_blade', name: 'Rèn Lại Ý Kiếm',
      trigger: 'duel', reqDesc: 'Tỉ thí và đánh thắng Lục Vô Danh để khơi dậy kiếm tâm',
      intro: 'Kiếm gãy nhưng kiếm ý chưa tàn! Ngươi dám tiếp ba chiêu của ta không?',
      reward: { gold: 380, xp: 520, title: 'Đoạn Kiếm Tri Kỷ', itemKind: 'black_iron', itemQty: 4 },
    },
    uniqueManual: { id: 'um_broken_void_slash', name: 'Đoạn Kiếm Trảm Không Pháp', type: 'proj', dmgMult: 2.85, range: 360, color: '#ff7043', cd: 4.2, desc: 'Chém ra tàn kiếm khí xé toạc không gian.' },
  },
  {
    id: 'hn_tipsy_daoist', nm: 'Túy Đạo Nhân Bạch Hồ Lô', title: 'Đạo Sĩ Say Rượu', regionId: 0,
    ...regPos(0, 1480, 1280), lv: 30, sprite: 'npc_tipsy_daoist', c: '#ffd54f',
    personality: { primary: 'free_spirited', secondary: 'humorous' },
    quest: {
      id: 'hq_tipsy_daoist', name: 'Chín Chén Say Tiên',
      trigger: 'riddle', reqDesc: 'Giải câu đố Đạo Học của Túy Đạo Nhân',
      riddle: { q: 'Thứ gì càng rót càng đầy, càng uống càng sáng tỏ tâm ma?', options: ['Tiên Tửu', 'Đạo Tâm', 'Nước Giếng'], answerIdx: 1 },
      intro: 'Khà khà! Uống say mới nhìn rõ thiên địa. Đáp trúng một câu đố của lão đạo đi!',
      reward: { gold: 300, xp: 480, title: 'Túy Tiên Đồng Đạo', itemKind: 'gift_fine_wine', itemQty: 2 },
    },
    uniqueManual: { id: 'um_drunken_nine_turns', name: 'Túy Tiên Cửu Chuyển Công', type: 'aoe', dmgMult: 2.55, range: 195, color: '#ffd54f', cd: 4.6, desc: 'Loạn vũ túy quyền hóa hồ lô linh khí đánh tan mọi kẻ địch xung quanh.' },
  },
  {
    id: 'hn_teahouse_maiden', nm: 'Trà Nương Tiểu Liên', title: 'Cô Gái Quán Trà', regionId: 0,
    ...regPos(0, 1520, 680), lv: 10, sprite: 'npc_teahouse_maiden', c: '#ff80ab',
    personality: { primary: 'naive', secondary: 'compassionate' },
    quest: {
      id: 'hq_teahouse_maiden', name: 'Hương Trà Đầu Xuân',
      trigger: 'gift', reqTag: 'flower', reqDesc: 'Tặng Tiểu Liên 1 nhánh Hoa Linh hoặc Trà Hoa',
      intro: 'Khách quan ơi, trà quán sắp hết hoa ướp trà rồi, nếu có Hoa Linh xin chia sẻ cho muội nhé!',
      reward: { gold: 220, xp: 300, title: 'Khách Quý Trà Quán', itemKind: 'dish_longevity_noodle', itemQty: 2 },
    },
    uniqueManual: null,
  },

  // ===== REGION 1: Cổ Lâm Sâm La (4 NPCs) =====
  {
    id: 'hn_spirit_woodcutter', nm: 'Lão Tiều Phu Mộc Thanh', title: 'Tiều Phu Núi Rừng', regionId: 1,
    ...regPos(1, 1420, 1180), lv: 18, sprite: 'npc_spirit_woodcutter', c: '#a5d6a7',
    personality: { primary: 'humble', secondary: 'loyal' },
    quest: {
      id: 'hq_spirit_woodcutter', name: 'Rìu Linh Phạt Mộc',
      trigger: 'slay', reqCount: 3, reqDesc: 'Hạ gục 3 yêu thú quấy nhiễu rừng Cổ Lâm',
      intro: 'Dạo này sói yêu kéo về gần bìa rừng quá, phiền đạo hữu dẹp giúp 3 con nhé.',
      reward: { gold: 340, xp: 480, title: 'Hộ Lâm Tráng Sĩ', itemKind: 'spirit_wood', itemQty: 5 },
    },
    uniqueManual: { id: 'um_azure_axe_cleave', name: 'Thanh Mộc Khai Sơn Phủ', type: 'aoe', dmgMult: 2.5, range: 185, color: '#69f0ae', cd: 4.5, desc: 'Bổ xuống một nhát linh phủ chấn động đại địa.' },
  },
  {
    id: 'hn_runaway_alchemist', nm: 'Đan Đồng Tiểu Hỏa', title: 'Đan Đồng Chạy Trốn', regionId: 1,
    ...regPos(1, 2240, 960), lv: 14, sprite: 'npc_runaway_alchemist', c: '#ffcc80',
    personality: { primary: 'timid', secondary: 'naive' },
    quest: {
      id: 'hq_runaway_alchemist', name: 'Gùi Thảo Dược Bị Đánh Rơi',
      trigger: 'gift', reqTag: 'herb', reqDesc: 'Tặng Tiểu Hỏa 1 phần Thảo Dược bất kỳ',
      intro: 'Huhu... đệ làm cháy lò của sư phụ nên bỏ trốn, giờ thiếu thuốc quá, đạo hữu cứu đệ với!',
      reward: { gold: 260, xp: 420, title: 'Ân Nhân Đan Đồng', itemKind: 'herb_1000', itemQty: 2 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_fox_tamer', nm: 'Ngự Thú Nương Hồ Nhi', title: 'Ngự Thú Sư Cổ Lâm', regionId: 1,
    ...regPos(1, 2860, 1620), lv: 22, sprite: 'npc_fox_tamer', c: '#ffab91',
    personality: { primary: 'romantic', secondary: 'generous' },
    quest: {
      id: 'hq_fox_tamer', name: 'Bữa Tiệc Của Tiểu Hồ',
      trigger: 'gift', reqTag: 'sweet', reqDesc: 'Tặng Hồ Nhi 1 món Ngọt hoặc Trái Cây',
      intro: 'Tiểu Bạch Hồ trên vai muội kén ăn lắm, chỉ thích đồ ngọt thơm dịu thôi!',
      reward: { gold: 360, xp: 500, title: 'Linh Thú Chi Hữu', itemKind: 'crop_sweet_peach', itemQty: 3 },
    },
    uniqueManual: { id: 'um_spirit_fox_charm', name: 'Thiên Hồ Huyễn Linh Trận', type: 'aoe', dmgMult: 2.45, range: 205, color: '#ff80ab', cd: 4.4, desc: 'Triệu hồi ảo ảnh cửu vĩ hồ đốt cháy thần hồn địch thủ.' },
  },
  {
    id: 'hn_bamboo_painter', nm: 'Trúc Lâm Họa Sĩ Mặc Thanh', title: 'Họa Sĩ Ẩn Cư', regionId: 1,
    ...regPos(1, 1980, 2050), lv: 26, sprite: 'npc_bamboo_painter', c: '#81c784',
    personality: { primary: 'aloof', secondary: 'calm' },
    quest: {
      id: 'hq_bamboo_painter', name: 'Mực Đen Vẽ Sơn Hà',
      trigger: 'affinity', reqAffinity: 120, reqDesc: 'Đạt Hảo Cảm >= 120 với Mặc Thanh',
      intro: 'Bút mực hữu hình, đạo ý vô hình. Không phải tri kỷ, chớ làm phiền tranh ta.',
      reward: { gold: 410, xp: 560, title: 'Họa Trung Tiên Khách', itemKind: 'gift_antique_jade', itemQty: 2 },
    },
    uniqueManual: { id: 'um_ink_landscape_seal', name: 'Sơn Hà Mặc Ấn Quyết', type: 'aoe', dmgMult: 2.7, range: 215, color: '#80cbc4', cd: 5.0, desc: 'Vung bút mặc hóa núi sông đè nát mọi kẻ địch.' },
  },

  // ===== REGION 2: Thủy Động Linh Hồ (4 NPCs) =====
  {
    id: 'hn_dragon_boatman', nm: 'Thủy Long Thuyền Phu', title: 'Lão Lái Đò Sông Linh', regionId: 2,
    ...regPos(2, 1620, 1460), lv: 25, sprite: 'npc_dragon_boatman', c: '#4fc3f7',
    personality: { primary: 'generous', secondary: 'free_spirited' },
    quest: {
      id: 'hq_dragon_boatman', name: 'Chèo Ngọc Qua Sông Dữ',
      trigger: 'slay', reqCount: 4, reqDesc: 'Dọn dẹp 4 yêu thú quanh vùng Thủy Động',
      intro: 'Sóng nước dạo này nổi cơn giận dữ vì thủy quái. Dẹp giúp ta 4 con, ta đãi lớn!',
      reward: { gold: 440, xp: 620, title: 'Hộ Thủy Hành Giả', itemKind: 'spirit_pearl', itemQty: 2 },
    },
    uniqueManual: { id: 'um_dragon_oar_wave', name: 'Thủy Long Phá Lãng Chưởng', type: 'proj', dmgMult: 2.75, range: 370, color: '#29b6f6', cd: 4.3, desc: 'Đánh ra sóng rồng cuộn trào nghiền nát mục tiêu.' },
  },
  {
    id: 'hn_lost_noblewoman', nm: 'Tiểu Thư Tô Uyển Nhi', title: 'Tiểu Thư Lạc Đường', regionId: 2,
    ...regPos(2, 2320, 1080), lv: 15, sprite: 'npc_lost_noblewoman', c: '#b3e5fc',
    personality: { primary: 'pessimistic', secondary: 'timid' },
    quest: {
      id: 'hq_lost_noblewoman', name: 'Chiếc Đèn Lồng Về Nhà',
      trigger: 'affinity', reqAffinity: 80, reqDesc: 'An ủi và đạt Hảo Cảm >= 80 với Tô Uyển Nhi',
      intro: 'Đoàn hộ vệ của gia tộc bị tán loạn trong sương mù... liệu ta có bao giờ trở về được không?',
      reward: { gold: 390, xp: 480, title: 'Hộ Hoa Sứ Giả', itemKind: 'gift_spirit_flower', itemQty: 3 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_flute_scholar', nm: 'Bạch Y Tiêu Khách Lâm Hiên', title: 'Thư Sinh Thổi Sáo', regionId: 2,
    ...regPos(2, 2820, 1780), lv: 29, sprite: 'npc_flute_scholar', c: '#90caf9',
    personality: { primary: 'romantic', secondary: 'humble' },
    quest: {
      id: 'hq_flute_scholar', name: 'Khúc Sáo Bích Hải',
      trigger: 'riddle', reqDesc: 'Đối đáp âm luật cùng Lâm Hiên',
      riddle: { q: 'Trong ngũ âm cổ đại: Cung, Thương, Giốc, Chủy... âm còn lại là gì?', options: ['Vũ', 'Huyền', 'Lôi'], answerIdx: 0 },
      intro: 'Tiếng sáo hòa cùng tiếng suối, đạo hữu có am hiểu cổ nhạc không?',
      reward: { gold: 450, xp: 640, title: 'Âm Luật Tri Âm', itemKind: 'enhance_stone', itemQty: 3 },
    },
    uniqueManual: { id: 'um_jade_flute_sonata', name: 'Bích Hải Triều Sinh Khúc', type: 'aoe', dmgMult: 2.6, range: 220, color: '#80deea', cd: 4.8, desc: 'Âm ba thanh tiêu chấn nhiếp tâm thần, công kích diện rộng.' },
  },
  {
    id: 'hn_poison_master', nm: 'Độc Y Mặc Cừu', title: 'Ẩn Sĩ Đầm Độc', regionId: 2,
    ...regPos(2, 1340, 2120), lv: 34, sprite: 'npc_poison_master', c: '#66bb6a',
    personality: { primary: 'suspicious', secondary: 'scheming' },
    quest: {
      id: 'hq_poison_master', name: 'Thử Độc Giải Dược',
      trigger: 'gift', reqTag: 'herb', reqDesc: 'Mang 1 loại Linh Thảo tới cho Độc Y Mặc Cừu',
      intro: 'Hừ, kẻ lạ mặt lại dám tới gần đầm độc của ta? Muốn nói chuyện thì giao dược liệu ra đây.',
      reward: { gold: 500, xp: 700, title: 'Bách Độc Bất Xâm', itemKind: 'herb_10000', itemQty: 1 },
    },
    uniqueManual: { id: 'um_emerald_venom_mist', name: 'U Minh Bích Độc Chưởng', type: 'aoe', dmgMult: 2.8, range: 195, color: '#66bb6a', cd: 4.9, desc: 'Giải phóng làn sương lục độc ăn mòn phòng ngự địch.' },
  },

  // ===== REGION 3: Hỏa Nham Phần Cốc (4 NPCs) =====
  {
    id: 'hn_mad_smith', nm: 'Cuồng Tượng Thiết Điên', title: 'Thợ Rèn Điên Hỏa Cốc', regionId: 3,
    ...regPos(3, 1580, 1240), lv: 36, sprite: 'npc_mad_smith', c: '#ff7043',
    personality: { primary: 'hot_tempered', secondary: 'generous' },
    quest: {
      id: 'hq_mad_smith', name: 'Đập Tan Thiết Cốt',
      trigger: 'gift', reqTag: 'ore', reqDesc: 'Tặng Thiết Điên 1 khối Khoáng Thạch hoặc Huyền Thiết',
      intro: 'HAHAHA! Lửa chưa đủ nóng! Đưa khoáng thạch tới đây để ta rèn ra thanh đao chém rách trời!',
      reward: { gold: 560, xp: 760, title: 'Hỏa Lô Cuồng Tượng', itemKind: 'enhance_stone', itemQty: 5 },
    },
    uniqueManual: { id: 'um_molten_hammer_smash', name: 'Phần Nham Liệt Địa Chùy', type: 'aoe', dmgMult: 2.95, range: 190, color: '#ff5722', cd: 5.0, desc: 'Giáng xuống một búa dung nham nổ tung mặt đất.' },
  },
  {
    id: 'hn_furnace_keeper', nm: 'Hỏa Đồng Hồng Anh', title: 'Thiếu Nữ Giữ Lò', regionId: 3,
    ...regPos(3, 2450, 1460), lv: 30, sprite: 'npc_furnace_keeper', c: '#ffab40',
    personality: { primary: 'humorous', secondary: 'hot_tempered' },
    quest: {
      id: 'hq_furnace_keeper', name: 'Đổi Lửa Lấy Chuyện Vui',
      trigger: 'slay', reqCount: 4, reqDesc: 'Hạ gục 4 yêu thú vùng Hỏa Nham',
      intro: 'Nóng muốn chảy mỡ rồi! Đạo hữu ra đánh giúp ta 4 con hỏa thú ngoài kia cho bớt ồn nhé!',
      reward: { gold: 490, xp: 680, title: 'Hộ Lò Tiên Hữu', itemKind: 'protect_charm', itemQty: 1 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_exiled_elder', nm: 'Cựu Trưởng Lão Hỏa Vân', title: 'Trưởng Lão Bị Trục Xuất', regionId: 3,
    ...regPos(3, 3050, 1920), lv: 44, sprite: 'npc_exiled_elder', c: '#ef5350',
    personality: { primary: 'pessimistic', secondary: 'conservative' },
    quest: {
      id: 'hq_exiled_elder', name: 'Oan Khuất Năm Xưa',
      trigger: 'duel', reqDesc: 'Tỉ thí chứng minh thực lực trước Cựu Trưởng Lão Hỏa Vân',
      intro: 'Ta bị phản đồ vu oan đuổi khỏi tông môn... Nếu ngươi đủ bản lĩnh thắng ta, ta sẽ gửi gắm tâm nguyện.',
      reward: { gold: 640, xp: 880, title: 'Chính Danh Trưởng Lão', itemKind: 'protect_charm', itemQty: 2 },
    },
    uniqueManual: { id: 'um_crimson_cloud_palm', name: 'Xích Vân Phần Thiên Chưởng', type: 'aoe', dmgMult: 3.05, range: 210, color: '#ff3d00', cd: 5.2, desc: 'Hỏa vân cuộn xoáy thiêu rụi toàn bộ mục tiêu trong phạm vi.' },
  },
  {
    id: 'hn_mine_foreman', nm: 'Đốc Công Quặng Thạch Hùng', title: 'Thủ Lĩnh Mỏ Linh Tinh', regionId: 3,
    ...regPos(3, 1920, 2180), lv: 28, sprite: 'npc_mine_foreman', c: '#ffb74d',
    personality: { primary: 'pragmatic', secondary: 'stingy' },
    quest: {
      id: 'hq_mine_foreman', name: 'Hợp Đồng Khai Khoáng',
      trigger: 'gift', reqTag: 'dish', reqDesc: 'Mang 1 phần Món Ăn Ngon cho đội thợ mỏ',
      intro: 'Làm ăn sòng phẳng: mang đồ ăn tiếp tế cho anh em thợ mỏ, ta trả công bằng Linh Tinh!',
      reward: { gold: 480, xp: 620, title: 'Đối Tác Mỏ Khoáng', itemKind: 'spirit_crystal_ore', itemQty: 4 },
    },
    uniqueManual: null,
  },

  // ===== REGION 4: Thiên Nguyên Cổ Thành (4 NPCs) =====
  {
    id: 'hn_jade_merchant', nm: 'Ngọc Thương Kim Vạn Tài', title: 'Phú Thương Thiên Nguyên', regionId: 4,
    ...regPos(4, 1520, 1080), lv: 26, sprite: 'npc_jade_merchant', c: '#ffd54f',
    personality: { primary: 'stingy', secondary: 'pragmatic' },
    quest: {
      id: 'hq_jade_merchant', name: 'Bàn Tính Không Sai Một Ly',
      trigger: 'riddle', reqDesc: 'Giải bài toán thương đạo của Kim Vạn Tài',
      riddle: { q: 'Mua 100 viên Linh Thạch hàng, bán lời 50% rồi giảm giá 20% — lời hay lỗ?', options: ['Lời 20%', 'Lời 30%', 'Hòa vốn'], answerIdx: 0 },
      intro: 'Làm giàu ở Thiên Nguyên phải nhanh tay lẹ mắt! Thử tính bài toán này xem!',
      reward: { gold: 650, xp: 580, title: 'Thần Toán Thương Đạo', itemKind: 'gift_antique_jade', itemQty: 2 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_royal_physician', nm: 'Ngự Y Hoa Đà Tái Thế', title: 'Thần Y Cổ Thành', regionId: 4,
    ...regPos(4, 2180, 1280), lv: 42, sprite: 'npc_royal_physician', c: '#69f0ae',
    personality: { primary: 'compassionate', secondary: 'calm' },
    quest: {
      id: 'hq_royal_physician', name: 'Tâm Y Tế Thế',
      trigger: 'gift', reqTag: 'herb', reqDesc: 'Đóng góp 1 phần Linh Thảo cứu dân nghèo',
      intro: 'Y giả phụ mẫu tâm. Chỉ cần mang thảo dược tới cứu người, ta nhất định báo đáp.',
      reward: { gold: 520, xp: 820, title: 'Nhân Tâm Diệu Thủ', itemKind: 'herb_10000', itemQty: 2 },
    },
    uniqueManual: { id: 'um_sacred_life_sutra', name: 'Hồi Xuân Tế Thế Thần Quyết', type: 'heal', dmgMult: 1.85, range: 200, color: '#69f0ae', cd: 7.0, desc: 'Hồi phục lượng lớn sinh lực và tịnh hóa thương tích cho bản thân.' },
  },
  {
    id: 'hn_zither_courtesan', nm: 'Cầm Cơ Mộng Dao', title: 'Đệ Nhất Cầm Sư', regionId: 4,
    ...regPos(4, 2740, 1680), lv: 34, sprite: 'npc_zither_courtesan', c: '#ff80ab',
    personality: { primary: 'romantic', secondary: 'aloof' },
    quest: {
      id: 'hq_zither_courtesan', name: 'Giai Điệu Tri Âm',
      trigger: 'affinity', reqAffinity: 150, reqDesc: 'Đạt Hảo Cảm >= 150 với Cầm Cơ Mộng Dao',
      intro: 'Đàn cổ bảy dây, mấy ai nghe thấu tiếng lòng? Nếu thật sự hiểu ta, khúc nhạc này dành riêng cho người.',
      reward: { gold: 580, xp: 780, title: 'Cầm Tâm Tri Kỷ', itemKind: 'gift_spirit_flower', itemQty: 3 },
    },
    uniqueManual: { id: 'um_seven_string_soul', name: 'Thất Huyền Đoạn Hồn Âm', type: 'proj', dmgMult: 2.85, range: 400, color: '#ff80ab', cd: 4.4, desc: 'Búng dây cầm bắn ra lưỡi âm ba sắc bén xuyên giáp.' },
  },
  {
    id: 'hn_antique_appraiser', nm: 'Giám Bảo Sư Cổ Minh', title: 'Bậc Thầy Cổ Vật', regionId: 4,
    ...regPos(4, 1760, 1980), lv: 38, sprite: 'npc_antique_appraiser', c: '#ffe082',
    personality: { primary: 'suspicious', secondary: 'conservative' },
    quest: {
      id: 'hq_antique_appraiser', name: 'Thật Giả Khó Lường',
      trigger: 'gift', reqTag: 'antique', reqDesc: 'Mang 1 Cổ Vật / Ngọc Bội cho Cổ Minh thẩm định',
      intro: 'Chín phần mười cổ vật ngoài chợ là đồ giả! Ngươi có món nào thật sự đáng xem không?',
      reward: { gold: 700, xp: 740, title: 'Tuệ Nhãn Giám Bảo', itemKind: 'enhance_stone', itemQty: 4 },
    },
    uniqueManual: null,
  },

  // ===== REGION 5: Hoàng Sa Hoang Mạc (4 NPCs) =====
  {
    id: 'hn_desert_trader', nm: 'Sa Mạc Thương Thủ A Lạp', title: 'Thủ Lĩnh Lạc Đà Thương Đội', regionId: 5,
    ...regPos(5, 1680, 1340), lv: 36, sprite: 'npc_desert_trader', c: '#ffcc80',
    personality: { primary: 'greedy', secondary: 'pragmatic' },
    quest: {
      id: 'hq_desert_trader', name: 'Hộ Tống Gia Vị Sa Mạc',
      trigger: 'slay', reqCount: 5, reqDesc: 'Dẹp 5 yêu thú sa mạc chắn đường thương đội',
      intro: 'Cướp cát và yêu thú làm ta lỗ nặng! Dẹp 5 con, ta chia ngay phần thưởng hậu hĩnh.',
      reward: { gold: 820, xp: 880, title: 'Sa Mạc Hộ Thương', itemKind: 'enhance_stone', itemQty: 4 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_retired_general', nm: 'Lão Tướng Quân Thiết Chiến', title: 'Cựu Trấn Biên Tướng Quân', regionId: 5,
    ...regPos(5, 2540, 1120), lv: 48, sprite: 'npc_retired_general', c: '#ffab40',
    personality: { primary: 'righteous', secondary: 'loyal' },
    quest: {
      id: 'hq_retired_general', name: 'Hào Khí Biên Thùy',
      trigger: 'duel', reqDesc: 'Tỉ thí kiếm pháp với Lão Tướng Quân Thiết Chiến',
      intro: 'Giáp đồng đã cũ nhưng chí bảo vệ bách tính không đổi! Cho ta xem bản lĩnh của ngươi!',
      reward: { gold: 780, xp: 1050, title: 'Thiết Huyết Chiến Hữu', itemKind: 'protect_charm', itemQty: 2 },
    },
    uniqueManual: { id: 'um_iron_legion_halberd', name: 'Thiết Kỵ Phá Quân Trận', type: 'aoe', dmgMult: 3.1, range: 215, color: '#ffab40', cd: 5.0, desc: 'Huyễn hóa binh khí chiến trường nghiền nát đội hình địch.' },
  },
  {
    id: 'hn_spear_veteran', nm: 'Thương Lão Tàn Binh', title: 'Lão Binh Thất Thế', regionId: 5,
    ...regPos(5, 2920, 1980), lv: 45, sprite: 'npc_spear_veteran', c: '#bcaaa4',
    personality: { primary: 'loyal', secondary: 'pessimistic' },
    quest: {
      id: 'hq_spear_veteran', name: 'Ngọn Thương Không Gục',
      trigger: 'gift', reqTag: 'wine', reqDesc: 'Tặng Lão Binh 1 bình Rượu mạnh tế đồng đội cũ',
      intro: 'Đồng đội năm xưa nằm hết dưới cát vàng rồi... Có chén rượu nào cho lão già này không?',
      reward: { gold: 660, xp: 940, title: 'Trọng Nghĩa Quân Tử', itemKind: 'black_iron', itemQty: 5 },
    },
    uniqueManual: { id: 'um_desert_dragon_lance', name: 'Hoàng Sa Bách Chiến Thương', type: 'proj', dmgMult: 3.0, range: 410, color: '#ffd54f', cd: 4.5, desc: 'Đâm ra một đạo thương mang xuyên thủng ngàn quân.' },
  },
  {
    id: 'hn_storyteller', nm: 'Thuyết Thư Nhân Tiêu Dao', title: 'Người Kể Chuyện Giang Hồ', regionId: 5,
    ...regPos(5, 1380, 1940), lv: 24, sprite: 'npc_storyteller', c: '#fff176',
    personality: { primary: 'humorous', secondary: 'free_spirited' },
    quest: {
      id: 'hq_storyteller', name: 'Truyền Thuyết Đại Lục',
      trigger: 'riddle', reqDesc: 'Đáp câu hỏi truyền thuyết cùng Tiêu Dao',
      riddle: { q: 'Khi Độ Kiếp, điều cấm kỵ nhất khiến Thiên Lôi tăng 500% sát thương là gì?', options: ['Có người thứ 2 bước vào vòng Lôi Vực', 'Đứng gần cây cổ thụ', 'Cầm vũ khí hệ Thủy'], answerIdx: 0 },
      intro: 'Phạch! Một tiếng quạt mở, ngàn năm cổ sự hiện ra! Đố ngươi biết bí mật Độ Kiếp!',
      reward: { gold: 520, xp: 700, title: 'Giang Hồ Bách Hiểu', itemKind: 'gift_fine_wine', itemQty: 2 },
    },
    uniqueManual: null,
  },

  // ===== REGION 6: Huyết Sát Ma Vực (4 NPCs) =====
  {
    id: 'hn_night_assassin', nm: 'Ảnh Sát Dạ Vô Thanh', title: 'Sát Thủ Đêm Đen', regionId: 6,
    ...regPos(6, 1560, 1280), lv: 52, sprite: 'npc_night_assassin', c: '#ce93d8',
    personality: { primary: 'scheming', secondary: 'aloof' },
    quest: {
      id: 'hq_night_assassin', name: 'Lưỡi Dao Trong Bóng Tối',
      trigger: 'slay', reqCount: 5, reqDesc: 'Hạ gục 5 kẻ địch tại Huyết Sát Ma Vực',
      intro: 'Ngươi bước vào Ma Vực mà chưa chết — khá đấy. Chứng minh tay ngươi đủ nhanh đi.',
      reward: { gold: 920, xp: 1200, title: 'Bóng Đêm Đồng Minh', itemKind: 'protect_charm', itemQty: 2 },
    },
    uniqueManual: { id: 'um_shadow_phantom_blade', name: 'Dạ Ảnh Vô Thanh Trảm', type: 'proj', dmgMult: 3.2, range: 380, color: '#ba68c8', cd: 4.1, desc: 'Ẩn thân tung liên hoàn ám ảnh trảm bạo kích cực cao.' },
  },
  {
    id: 'hn_bone_hermit', nm: 'Cốt Trượng Lão Ma', title: 'Ẩn Sĩ Khô Cốt', regionId: 6,
    ...regPos(6, 2680, 1520), lv: 56, sprite: 'npc_bone_hermit', c: '#b0bec5',
    personality: { primary: 'envious', secondary: 'suspicious' },
    quest: {
      id: 'hq_bone_hermit', name: 'Khảo Nghiệm Ma Tâm',
      trigger: 'duel', reqDesc: 'Đánh bại Cốt Trượng Lão Ma trong trận tỉ thí',
      intro: 'Hắc hắc... bọn chính đạo giả nhân giả nghĩa các ngươi ta ghét nhất! Thắng nổi ta hãy nói chuyện!',
      reward: { gold: 980, xp: 1320, title: 'Phá Ma Cường Giả', itemKind: 'enhance_stone', itemQty: 6 },
    },
    uniqueManual: { id: 'um_nether_bone_nova', name: 'U Minh Cốt Ấn Pháp', type: 'aoe', dmgMult: 3.15, range: 220, color: '#b39ddb', cd: 5.1, desc: 'Kích nổ minh hỏa cổ ấn rút cạn sinh cơ địch.' },
  },
  {
    id: 'hn_silver_bounty', nm: 'Ngân Diện Săn Thưởng Khách', title: 'Thợ Săn Tiền Thưởng', regionId: 6,
    ...regPos(6, 2120, 2140), lv: 50, sprite: 'npc_silver_bounty', c: '#90a4ae',
    personality: { primary: 'fickle', secondary: 'greedy' },
    quest: {
      id: 'hq_silver_bounty', name: 'Hợp Đồng Đẫm Máu',
      trigger: 'gift', reqTag: 'blade', reqDesc: 'Giao 1 Đá Mài Đao hoặc Huyền Thiết cho Ngân Diện',
      intro: 'Ai trả giá cao ta làm việc cho kẻ đó. Mang nguyên liệu rèn đao tốt tới đây giao dịch!',
      reward: { gold: 880, xp: 1080, title: 'Khách VIP Hắc Thị', itemKind: 'gift_whetstone', itemQty: 3 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_tavern_brawler', nm: 'Cuồng Hán Thiết Quyền', title: 'Đấu Sĩ Tửu Quán', regionId: 6,
    ...regPos(6, 1340, 1880), lv: 46, sprite: 'npc_tavern_brawler', c: '#ff8a65',
    personality: { primary: 'battle_maniac', secondary: 'hot_tempered' },
    quest: {
      id: 'hq_tavern_brawler', name: 'Đấu Quyền Uống Rượu',
      trigger: 'duel', reqDesc: 'Thắng Thiết Quyền trong trận giao đấu tay đôi',
      intro: 'Uống một vò, đánh một trận! Đừng nói nhiều, giơ nắm đấm lên!',
      reward: { gold: 760, xp: 1020, title: 'Thiết Quyền Đệ Nhất', itemKind: 'gift_fine_wine', itemQty: 3 },
    },
    uniqueManual: { id: 'um_tyrant_iron_fist', name: 'Bá Vương Phá Thiên Quyền', type: 'aoe', dmgMult: 3.05, range: 175, color: '#ff7043', cd: 4.3, desc: 'Một quyền bá đạo chấn nát hộ thuẫn và hất tung kẻ địch.' },
  },

  // ===== REGION 7: Lôi Vực Cổ Điện (4 NPCs) =====
  {
    id: 'hn_thunder_warden', nm: 'Lôi Điện Thủ Vệ Lôi Bá', title: 'Thủ Hộ Giả Lôi Vực', regionId: 7,
    ...regPos(7, 1620, 1360), lv: 58, sprite: 'npc_thunder_warden', c: '#7c4dff',
    personality: { primary: 'conservative', secondary: 'righteous' },
    quest: {
      id: 'hq_thunder_warden', name: 'Thử Thách Thiên Lôi',
      trigger: 'slay', reqCount: 5, reqDesc: 'Hạ gục 5 yêu thú Lôi Vực',
      intro: 'Lôi Vực là đất thiêng, kẻ tâm thuật bất chính chớ bước vào! Hãy thanh trừng 5 yêu thú gần đây.',
      reward: { gold: 1050, xp: 1450, title: 'Lôi Đình Hộ Vệ', itemKind: 'protect_charm', itemQty: 2 },
    },
    uniqueManual: { id: 'um_nine_heavens_halberd', name: 'Cửu Thiên Lôi Ngục Kích', type: 'aoe', dmgMult: 3.3, range: 230, color: '#b388ff', cd: 5.2, desc: 'Triệu hồi cửu thiên thần lôi giáng xuống tạo lôi ngục.' },
  },
  {
    id: 'hn_prodigy_swordsman', nm: 'Kiếm Đạo Thiên Tài Diệp Thần', title: 'Thiếu Niên Kiếm Sư', regionId: 7,
    ...regPos(7, 2520, 1140), lv: 54, sprite: 'npc_prodigy_swordsman', c: '#40c4ff',
    personality: { primary: 'arrogant', secondary: 'battle_maniac' },
    quest: {
      id: 'hq_prodigy_swordsman', name: 'Luận Kiếm Thiên Kiêu',
      trigger: 'duel', reqDesc: 'Đánh bại Diệp Thần để khiến hắn tâm phục',
      intro: 'Đồng lứa chưa ai đỡ nổi ba kiếm của ta. Ngươi tự tin thì rút kiếm ra!',
      reward: { gold: 980, xp: 1380, title: 'Thiên Kiêu Chi Vương', itemKind: 'enhance_stone', itemQty: 5 },
    },
    uniqueManual: { id: 'um_azure_lightning_sword', name: 'Thanh Lôi Ngự Kiếm Quyết', type: 'proj', dmgMult: 3.25, range: 430, color: '#40c4ff', cd: 4.2, desc: 'Ngự kiếm hóa lôi quang truy kích mục tiêu tốc độ tia chớp.' },
  },
  {
    id: 'hn_iron_constable', nm: 'Thiết Diện Bộ Đầu Nghiêm Chính', title: 'Tổng Bộ Đầu Đại Lục', regionId: 7,
    ...regPos(7, 2240, 2060), lv: 50, sprite: 'npc_iron_constable', c: '#90caf9',
    personality: { primary: 'righteous', secondary: 'conservative' },
    quest: {
      id: 'hq_iron_constable', name: 'Lệnh Truy Nã Tà Tu',
      trigger: 'slay', reqCount: 4, reqDesc: 'Tiêu diệt 4 Tà Tu hoặc Yêu Thú hung hãn',
      intro: 'Pháp luật nghiêm minh! Giúp ta truy bắt 4 tên hung đồ, công lao sẽ được ghi nhận.',
      reward: { gold: 960, xp: 1280, title: 'Thiết Diện Thanh Thiên', itemKind: 'protect_charm', itemQty: 2 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_mystery_beggar', nm: 'Hành Khất Thần Bí Hồng Lão', title: 'Ăn Mày Ẩn Thế', regionId: 7,
    ...regPos(7, 1320, 2140), lv: 65, sprite: 'npc_mystery_beggar', c: '#d7ccc8',
    personality: { primary: 'generous', secondary: 'humorous' },
    quest: {
      id: 'hq_mystery_beggar', name: 'Một Bát Cơm Đổi Thần Công',
      trigger: 'gift', reqTag: 'dish', reqDesc: 'Tặng Hồng Lão 1 phần Món Ăn nóng hổi',
      intro: 'Đói quá rồi đạo hữu ơi... cho lão ăn mày bát mì hay đĩa cá, biết đâu đại cơ duyên tới đấy!',
      reward: { gold: 1100, xp: 1550, title: 'Cái Bang Tri Âm', itemKind: 'herb_10000', itemQty: 2 },
    },
    uniqueManual: { id: 'um_dragon_subduing_palm', name: 'Hàng Long Thập Bát Chưởng', type: 'aoe', dmgMult: 3.4, range: 235, color: '#ffd54f', cd: 5.0, desc: 'Kim long gầm vang chấn động sơn hà, uy lực tuyệt đỉnh.' },
  },

  // ===== REGION 8: Tuyệt Băng Hàn Vực (4 NPCs) =====
  {
    id: 'hn_ice_swordswoman', nm: 'Băng Sương Kiếm Cơ Hàn Tuyết', title: 'Nữ Kiếm Khách Hàn Vực', regionId: 8,
    ...regPos(8, 1740, 1320), lv: 62, sprite: 'npc_ice_swordswoman', c: '#80deea',
    personality: { primary: 'aloof', secondary: 'righteous' },
    quest: {
      id: 'hq_ice_swordswoman', name: 'Kiếm Tâm Như Băng',
      trigger: 'affinity', reqAffinity: 160, reqDesc: 'Đạt Hảo Cảm >= 160 với Hàn Tuyết',
      intro: 'Gió tuyết ngàn năm chẳng làm ta lạnh bằng lòng người. Đừng tới gần nếu không đủ chân thành.',
      reward: { gold: 1180, xp: 1620, title: 'Hàn Băng Tri Kỷ', itemKind: 'protect_charm', itemQty: 2 },
    },
    uniqueManual: { id: 'um_frost_soul_sword', name: 'Huyền Băng Đoạn Hồn Kiếm', type: 'proj', dmgMult: 3.35, range: 430, color: '#80deea', cd: 4.3, desc: 'Bắn ra hàn băng kiếm khí đóng băng huyết mạch địch.' },
  },
  {
    id: 'hn_snow_hunter', nm: 'Tuyết Sơn Thợ Săn Bạch Lang', title: 'Thợ Săn Núi Tuyết', regionId: 8,
    ...regPos(8, 2580, 1480), lv: 56, sprite: 'npc_snow_hunter', c: '#cfd8dc',
    personality: { primary: 'calm', secondary: 'loyal' },
    quest: {
      id: 'hq_snow_hunter', name: 'Săn Băng Lang Vương',
      trigger: 'slay', reqCount: 5, reqDesc: 'Hạ gục 5 yêu thú tại Tuyệt Băng Hàn Vực',
      intro: 'Bão tuyết sắp tràn về, bầy băng thú hung dữ hơn mọi khi. Cùng ta dẹp 5 con nhé.',
      reward: { gold: 1080, xp: 1500, title: 'Tuyết Nguyên Liệp Thủ', itemKind: 'enhance_stone', itemQty: 6 },
    },
    uniqueManual: { id: 'um_glacial_arrow_rain', name: 'Hàn Phong Xuyên Vân Tiễn', type: 'proj', dmgMult: 3.1, range: 450, color: '#b3e5fc', cd: 4.1, desc: 'Bắn ra loạt băng tiễn tầm xa cực chuẩn xác.' },
  },
  {
    id: 'hn_stone_artisan', nm: 'Thạch Điêu Đại Sư Thạch Cổ', title: 'Nghệ Nhân Khắc Đá', regionId: 8,
    ...regPos(8, 2060, 2120), lv: 48, sprite: 'npc_stone_artisan', c: '#bcaaa4',
    personality: { primary: 'humble', secondary: 'pragmatic' },
    quest: {
      id: 'hq_stone_artisan', name: 'Tạc Tượng Tiên Hiền',
      trigger: 'gift', reqTag: 'ore', reqDesc: 'Tặng Thạch Cổ 1 khối Tinh Thạch hoặc Quặng quý',
      intro: 'Cả đời ta chỉ muốn tạc xong bức tượng Tiên Đế bằng linh thạch băng vĩnh cửu.',
      reward: { gold: 980, xp: 1320, title: 'Thạch Tâm Đồng Đạo', itemKind: 'spirit_crystal_ore', itemQty: 5 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_autumn_monk', nm: 'Thu Diệp Thiền Sư', title: 'Cao Tăng Du Phương', regionId: 8,
    ...regPos(8, 1340, 1980), lv: 64, sprite: 'npc_autumn_monk', c: '#ffb74d',
    personality: { primary: 'compassionate', secondary: 'humble' },
    quest: {
      id: 'hq_autumn_monk', name: 'Lá Thu Rơi Về Cội',
      trigger: 'riddle', reqDesc: 'Đàm đạo Thiền Tông cùng Thu Diệp Thiền Sư',
      riddle: { q: 'Cây bồ đề vốn không phải cây, gương sáng cũng không có đài — tâm tĩnh ở đâu?', options: ['Ở chính nội tâm mình', 'Ở đỉnh núi cao', 'Ở kho báu vàng bạc'], answerIdx: 0 },
      intro: 'A Di Đà Phật. Giữa băng tuyết lạnh giá, thí chủ có nhận ra hơi ấm thiền tâm?',
      reward: { gold: 1120, xp: 1680, title: 'Thiền Tâm Tự Tại', itemKind: 'herb_10000', itemQty: 2 },
    },
    uniqueManual: { id: 'um_vajra_autumn_staff', name: 'Kim Cang Phục Ma Trượng Pháp', type: 'aoe', dmgMult: 3.3, range: 215, color: '#ffb74d', cd: 4.9, desc: 'Phật quang kim cang quét sạch tà ma và bảo hộ thân tâm.' },
  },

  // ===== REGION 9: Thần Vực Hỗn Nguyên (4 NPCs) =====
  {
    id: 'hn_blind_seer', nm: 'Manh Nhãn Thiên Cơ Tử', title: 'Bán Tiên Bói Toán', regionId: 9,
    ...regPos(9, 1580, 1260), lv: 74, sprite: 'npc_blind_seer', c: '#ce93d8',
    personality: { primary: 'suspicious', secondary: 'calm' },
    quest: {
      id: 'hq_blind_seer', name: 'Bói Một Quẻ Thiên Mệnh',
      trigger: 'riddle', reqDesc: 'Giải quẻ bát quái của Thiên Cơ Tử',
      riddle: { q: 'Trong Bát Quái, quẻ nào đại diện cho Trời (Thiên)?', options: ['Càn', 'Khôn', 'Ly'], answerIdx: 0 },
      intro: 'Mắt phàm không nhìn nhưng tâm nhãn thấu tam giới. Thử giải quẻ này xem duyên phận tới đâu!',
      reward: { gold: 1450, xp: 2100, title: 'Thiên Cơ Khám Phá', itemKind: 'protect_charm', itemQty: 3 },
    },
    uniqueManual: { id: 'um_bagua_heaven_seal', name: 'Bát Quái Thiên Cơ Trận', type: 'aoe', dmgMult: 3.5, range: 245, color: '#ce93d8', cd: 5.3, desc: 'Triệu hồi trận đồ bát quái xoay chuyển càn khôn.' },
  },
  {
    id: 'hn_shaolin_monk', nm: 'La Hán Hành Giả Bất Bại', title: 'Võ Tăng Hỗn Nguyên', regionId: 9,
    ...regPos(9, 2460, 1180), lv: 76, sprite: 'npc_shaolin_monk', c: '#ffca28',
    personality: { primary: 'battle_maniac', secondary: 'righteous' },
    quest: {
      id: 'hq_shaolin_monk', name: 'Thập Bát La Hán Thử Thách',
      trigger: 'duel', reqDesc: 'Thắng Võ Tăng Bất Bại trong trận luận võ',
      intro: 'A Di Đà Phật! Bần tăng tu thể thuật trăm năm, mong được giao đấu một trận sảng khoái!',
      reward: { gold: 1520, xp: 2250, title: 'La Hán Kim Thân', itemKind: 'enhance_stone', itemQty: 8 },
    },
    uniqueManual: { id: 'um_arhat_golden_bell', name: 'Kim Chung Trạo La Hán Công', type: 'aoe', dmgMult: 3.45, range: 210, color: '#ffca28', cd: 4.8, desc: 'Bùng nổ kim quang hộ thể chấn vỡ toàn bộ công kích.' },
  },
  {
    id: 'hn_chess_master', nm: 'Kỳ Thánh Huyền Cơ', title: 'Kỳ Thủ Cờ Vây Ẩn Thế', regionId: 9,
    ...regPos(9, 2760, 1980), lv: 78, sprite: 'npc_chess_master', c: '#e0e0e0',
    personality: { primary: 'pragmatic', secondary: 'calm' },
    quest: {
      id: 'hq_chess_master', name: 'Thế Cờ Trăm Năm',
      trigger: 'affinity', reqAffinity: 180, reqDesc: 'Đạt Hảo Cảm >= 180 khi đối cờ với Kỳ Thánh',
      intro: 'Thiên địa như bàn cờ, chúng sinh như quân tử. Ngồi xuống đi một nước với lão phu.',
      reward: { gold: 1580, xp: 2300, title: 'Huyền Cơ Kỳ Thánh', itemKind: 'gift_antique_jade', itemQty: 3 },
    },
    uniqueManual: { id: 'um_heaven_go_array', name: 'Thiên Địa Kỳ Cục Trận', type: 'aoe', dmgMult: 3.55, range: 250, color: '#e0e0e0', cd: 5.4, desc: 'Hóa trăm quân cờ hắc bạch bao vây và nghiền nát địch.' },
  },
  {
    id: 'hn_blind_swordsaint', nm: 'Manh Kiếm Thánh Độc Cô', title: 'Kiếm Thánh Bịt Mắt', regionId: 9,
    ...regPos(9, 1480, 2140), lv: 80, sprite: 'npc_blind_swordsaint', c: '#ffffff',
    personality: { primary: 'arrogant', secondary: 'aloof' },
    quest: {
      id: 'hq_blind_swordsaint', name: 'Một Kiếm Định Sinh Tử',
      trigger: 'duel', reqDesc: 'Đánh bại Manh Kiếm Thánh Độc Cô',
      intro: 'Ta tự bịt mắt vì thiên hạ không còn ai đáng để ta mở mắt nhìn. Cho ta thấy kiếm của ngươi!',
      reward: { gold: 1800, xp: 2600, title: 'Kiếm Thánh Truyền Nhân', itemKind: 'protect_charm', itemQty: 3 },
    },
    uniqueManual: { id: 'um_solitary_nine_swords', name: 'Độc Cô Cửu Kiếm Quyết', type: 'proj', dmgMult: 3.7, range: 460, color: '#ffffff', cd: 4.3, desc: 'Phá tận thiên hạ chiêu thức, vô chiêu thắng hữu chiêu.' },
  },

  // ===== THÁNH THIÊN GIỚI (8 Celestial Hidden NPCs!) =====
  {
    id: 'hn_crane_immortal', nm: 'Bạch Hạc Tiên Ông', title: 'Tiên Ông Vườn Bàn Đào', regionId: 'celestial', celestial: true,
    x: 620, y: 1220, lv: 92, sprite: 'npc_crane_immortal', c: '#fff9c4',
    personality: { primary: 'free_spirited', secondary: 'compassionate' },
    quest: {
      id: 'hq_crane_immortal', name: 'Vũ Dực Thanh Phong',
      trigger: 'gift', reqTag: 'sweet', reqDesc: 'Tặng Bạch Hạc Tiên Ông 1 quả Đào Ngọt hoặc món ngọt',
      intro: 'Hạc trắng bay ngang chín tầng mây, chỉ nhớ hương đào ngọt nơi nhân gian!',
      reward: { gold: 2400, xp: 3400, title: 'Hạc Vũ Tiên Khách', itemKind: 'herb_10000', itemQty: 3 },
    },
    uniqueManual: { id: 'um_white_crane_ascension', name: 'Bạch Hạc Lăng Không Quyết', type: 'proj', dmgMult: 3.8, range: 480, color: '#fff9c4', cd: 4.2, desc: 'Hóa tiên hạc bạch quang xuyên thấu cửu thiên.' },
  },
  {
    id: 'hn_star_astronomer', nm: 'Tinh Tượng Thái Sử', title: 'Quản Tinh Tiên Quan', regionId: 'celestial', celestial: true,
    x: 1840, y: 380, lv: 95, sprite: 'npc_star_astronomer', c: '#9fa8da',
    personality: { primary: 'calm', secondary: 'conservative' },
    quest: {
      id: 'hq_star_astronomer', name: 'Chỉnh Lại Tinh Đồ',
      trigger: 'riddle', reqDesc: 'Giải mật mã tinh tượng của Thái Sử',
      riddle: { q: 'Chòm sao nào gồm 7 ngôi sao chỉ phương Bắc định hướng cho tu sĩ?', options: ['Bắc Đẩu Thất Tinh', 'Nam Thập Tự', 'Thiên Lang'], answerIdx: 0 },
      intro: 'Ngàn sao chuyển dịch báo hiệu đại kiếp. Đáp đúng thiên văn, ta ban bí thuật!',
      reward: { gold: 2600, xp: 3600, title: 'Quan Tinh Tiên Sứ', itemKind: 'protect_charm', itemQty: 3 },
    },
    uniqueManual: { id: 'um_big_dipper_starfall', name: 'Bắc Đẩu Tinh Hà Trận', type: 'aoe', dmgMult: 3.9, range: 265, color: '#9fa8da', cd: 5.2, desc: 'Kéo ánh sao Bắc Đẩu giáng xuống hủy diệt mọi yêu tà.' },
  },
  {
    id: 'hn_lotus_fairy', nm: 'Thanh Liên Tiên Tử', title: 'Tiên Tử Hàn Băng Trì', regionId: 'celestial', celestial: true,
    x: 2100, y: 2340, lv: 90, sprite: 'npc_lotus_fairy', c: '#ffe082',
    personality: { primary: 'compassionate', secondary: 'romantic' },
    quest: {
      id: 'hq_lotus_fairy', name: 'Sen Vàng Nở Giữa Băng',
      trigger: 'gift', reqTag: 'flower', reqDesc: 'Tặng Thanh Liên Tiên Tử 1 đóa Hoa Linh',
      intro: 'Hàn Băng Trì tuy đẹp nhưng cô tịch, một đóa hoa từ hạ giới cũng đủ làm ấm lòng tiên.',
      reward: { gold: 2500, xp: 3500, title: 'Thanh Liên Chi Hữu', itemKind: 'gift_spirit_flower', itemQty: 4 },
    },
    uniqueManual: { id: 'um_golden_lotus_bloom', name: 'Tịnh Thế Kim Liên Quyết', type: 'heal', dmgMult: 2.2, range: 240, color: '#ffe082', cd: 6.5, desc: 'Kim liên nở rộ hồi phục cực đại sinh lực và xóa sạch suy yếu.' },
  },
  {
    id: 'hn_heaven_gatekeeper', nm: 'Nam Thiên Kim Giáp Tướng', title: 'Thiên Tướng Giữ Cổng', regionId: 'celestial', celestial: true,
    x: 1580, y: 1400, lv: 96, sprite: 'npc_heaven_gatekeeper', c: '#ffd740',
    personality: { primary: 'loyal', secondary: 'conservative' },
    quest: {
      id: 'hq_heaven_gatekeeper', name: 'Khảo Hạch Thiên Tướng',
      trigger: 'duel', reqDesc: 'Đấu với Kim Giáp Thiên Tướng chứng minh bản lĩnh Phi Thăng',
      intro: 'Kẻ mới phi thăng từ hạ giới? Tiếp nổi một kích của bản tướng rồi hãy vào đại điện!',
      reward: { gold: 2800, xp: 3900, title: 'Nam Thiên Dũng Tướng', itemKind: 'enhance_stone', itemQty: 10 },
    },
    uniqueManual: { id: 'um_heavenly_gold_spear', name: 'Nam Thiên Kim Giáp Kích', type: 'proj', dmgMult: 3.95, range: 450, color: '#ffd740', cd: 4.5, desc: 'Thiên kích kim quang bổ đôi tầng mây, sát thương áp đảo.' },
  },
  {
    id: 'hn_jade_chronicler', nm: 'Ngọc Giản Tiên Sử', title: 'Chưởng Quản Tàng Kinh Thiên Giới', regionId: 'celestial', celestial: true,
    x: 2620, y: 1220, lv: 94, sprite: 'npc_jade_chronicler', c: '#80cbc4',
    personality: { primary: 'humble', secondary: 'calm' },
    quest: {
      id: 'hq_jade_chronicler', name: 'Bổ Sung Cổ Sử',
      trigger: 'affinity', reqAffinity: 150, reqDesc: 'Đạt Hảo Cảm >= 150 với Ngọc Giản Tiên Sử',
      intro: 'Vạn năm sử sách nằm gọn trong tay ta, nhưng ta vẫn thích nghe chuyện từ hạ giới.',
      reward: { gold: 2500, xp: 3700, title: 'Thiên Sử Học Giả', itemKind: 'gift_antique_jade', itemQty: 4 },
    },
    uniqueManual: { id: 'um_jade_slip_scripture', name: 'Thái Cổ Ngọc Giản Kinh', type: 'aoe', dmgMult: 3.85, range: 250, color: '#80cbc4', cd: 5.0, desc: 'Tế xuất vạn đạo cổ tự chấn áp thần hồn địch.' },
  },
  {
    id: 'hn_phoenix_matriarch', nm: 'Phượng Hoàng Đan Mẫu', title: 'Tổ Sư Đan Đạo Thiên Giới', regionId: 'celestial', celestial: true,
    x: 3480, y: 1380, lv: 98, sprite: 'npc_phoenix_matriarch', c: '#ff7043',
    personality: { primary: 'generous', secondary: 'hot_tempered' },
    quest: {
      id: 'hq_phoenix_matriarch', name: 'Ngọn Lửa Phượng Hoàng',
      trigger: 'gift', reqTag: 'herb', reqDesc: 'Dâng 1 phần Dược Liệu quý cho Phượng Hoàng Đan Mẫu',
      intro: 'Ngươi cũng tu luyện Đan Đạo sao? Đưa ta xem chất lượng dược liệu ngươi trồng nào!',
      reward: { gold: 3000, xp: 4200, title: 'Phượng Hỏa Đan Đệ Tử', itemKind: 'herb_10000', itemQty: 4 },
    },
    uniqueManual: { id: 'um_phoenix_nirvana_flame', name: 'Phượng Hoàng Niết Bàn Hỏa', type: 'aoe', dmgMult: 4.05, range: 260, color: '#ff5722', cd: 5.4, desc: 'Bùng phát phượng hỏa thiêu trụi mọi chướng ngại.' },
  },
  {
    id: 'hn_celestial_envoy', nm: 'Thiên Đình Chiếu Sứ', title: 'Sứ Giả Truyền Chỉ', regionId: 'celestial', celestial: true,
    x: 2360, y: 420, lv: 91, sprite: 'npc_celestial_envoy', c: '#ffe082',
    personality: { primary: 'fickle', secondary: 'pragmatic' },
    quest: {
      id: 'hq_celestial_envoy', name: 'Phong Thư Mật Chỉ',
      trigger: 'gift', reqTag: 'antique', reqDesc: 'Tặng Thiên Đình Chiếu Sứ 1 Cổ Vật quý',
      intro: 'Chiếu chỉ thiên đình nhiều vô kể, đạo hữu biết điều chút thì mọi việc đều hanh thông!',
      reward: { gold: 2400, xp: 3300, title: 'Khách Quý Thiên Đình', itemKind: 'enhance_stone', itemQty: 8 },
    },
    uniqueManual: null,
  },
  {
    id: 'hn_sword_emperor', nm: 'Thái Cổ Kiếm Đế Tàn Hồn', title: 'Kiếm Đế Thượng Cổ', regionId: 'celestial', celestial: true,
    x: 3560, y: 1620, lv: 105, sprite: 'npc_sword_emperor', c: '#e0f7fa',
    personality: { primary: 'envious', secondary: 'arrogant' },
    quest: {
      id: 'hq_sword_emperor', name: 'Vấn Đỉnh Kiếm Đế',
      trigger: 'duel', reqDesc: 'Đánh bại Tàn Hồn Thái Cổ Kiếm Đế',
      intro: 'Hậu thế lại có kẻ dám xưng kiếm tu trước mặt bản đế? Rút kiếm ra, thắng nổi ta thì truyền thừa thuộc về ngươi!',
      reward: { gold: 3600, xp: 5200, title: 'Thái Cổ Kiếm Đế Truyền Nhân', itemKind: 'protect_charm', itemQty: 4 },
    },
    uniqueManual: { id: 'um_primordial_sword_emperor', name: 'Thái Cổ Kiếm Đế Quyết', type: 'proj', dmgMult: 4.3, range: 500, color: '#e0f7fa', cd: 4.6, desc: 'Vạn kiếm quy tông — tuyệt học tối thượng độc nhất vô nhị của Kiếm Đế.' },
  },
];

export const LOWER_REALM_HIDDEN_NPCS = HIDDEN_NPCS.filter((n) => !n.celestial);
export const CELESTIAL_HIDDEN_NPCS = HIDDEN_NPCS.filter((n) => !!n.celestial);
export const UNIQUE_MANUAL_NPCS = HIDDEN_NPCS.filter((n) => !!n.uniqueManual);
export const HIDDEN_NPC_BY_NAME = Object.fromEntries(HIDDEN_NPCS.map((n) => [n.nm, n]));
export const HIDDEN_NPC_BY_ID = Object.fromEntries(HIDDEN_NPCS.map((n) => [n.id, n]));
