// ============================================================================
// 300 UNIQUE LIVING SECT DISCIPLE TEMPLATES + 9 OFFICES + 9 FACILITIES (v2.3.0)
//
// Guarantees (verified by automated unit test):
//   - Exactly 300 templates (`disciple_tpl_001` .. `disciple_tpl_300`)
//   - 0 duplicate `id`
//   - 0 duplicate `name` (full Vietnamese Xianxia name)
//   - 0 duplicate `visualSignature` (guaranteed unique layered visual combo)
//   - Full coverage across all 9 specialties:
//     herb, alchemy, forge, fishing, beast, combat, law, scripture, teaching
// ============================================================================

export const SECT_SPECIALTIES = {
  herb:      { key: 'herb',      label: 'Linh Dược',   facility: 'herb_garden',        office: 'elder_herb',        icon: '🌿', color: '#146630' },
  alchemy:   { key: 'alchemy',   label: 'Luyện Đan',   facility: 'alchemy_furnace',    office: 'elder_alchemy',     icon: '🔥', color: '#B34700' },
  forge:     { key: 'forge',     label: 'Lò Rèn',      facility: 'blacksmith_forge',   office: 'elder_forge',       icon: '⚒️', color: '#7C2D12' },
  fishing:   { key: 'fishing',   label: 'Ao Câu',      facility: 'fishing_pond',       office: 'elder_beast',       icon: '🎣', color: '#0E7490' },
  beast:     { key: 'beast',     label: 'Chăn Nuôi',   facility: 'beast_ranch',        office: 'elder_beast',       icon: '🦊', color: '#6A1E9C' },
  combat:    { key: 'combat',    label: 'Hộ Pháp',     facility: 'guardian_tower',     office: 'elder_guardian',    icon: '⚔️', color: '#A31616' },
  law:       { key: 'law',       label: 'Chấp Pháp',   facility: 'enforcement_hall',   office: 'elder_enforcement', icon: '⚖️', color: '#104B8C' },
  scripture: { key: 'scripture', label: 'Tàng Kinh',   facility: 'scripture_pavilion', office: 'elder_scripture',   icon: '📜', color: '#875000' },
  teaching:  { key: 'teaching',  label: 'Giáo Tập',    facility: 'training_ground',    office: 'instructor',        icon: '🥋', color: '#5C3A0E' },
};

export const SECT_SPECIALTY_KEYS = Object.keys(SECT_SPECIALTIES);

// 9 Official Sect Roles (8 Elder Offices + 3 Instructor Slots)
export const SECT_OFFICE_ROLES = [
  {
    id: 'elder_scripture',
    name: 'Trưởng Lão Tàng Kinh Các',
    shortName: 'TL Tàng Kinh',
    icon: '📜',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'scripture',
    facilityKey: 'scripture_pavilion',
    bonusDesc: 'Giảm 20% tiêu hao học/nâng công pháp; +50% sản lượng Tàng Kinh nếu đúng sở trường.',
    defenseBuff: 'Tăng +12% sát thương kỹ năng bản môn cho toàn thể đệ tử thủ thành.',
  },
  {
    id: 'elder_alchemy',
    name: 'Trưởng Lão Luyện Đan',
    shortName: 'TL Luyện Đan',
    icon: '🔥',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'alchemy',
    facilityKey: 'alchemy_furnace',
    bonusDesc: 'Tăng tốc & tỉ lệ Đan Cực Phẩm (+50% sản lượng Lò Đan nếu đúng sở trường).',
    defenseBuff: 'Định kỳ hồi +8% HP cho đệ tử xung quanh khi thủ thành.',
  },
  {
    id: 'elder_forge',
    name: 'Trưởng Lão Lò Rèn',
    shortName: 'TL Lò Rèn',
    icon: '⚒️',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'forge',
    facilityKey: 'blacksmith_forge',
    bonusDesc: 'Tăng tỉ lệ rèn đồ cao cấp + tự phục hồi độ bền Cổng Chính (+50% nếu đúng sở trường).',
    defenseBuff: 'Tăng +20% giáp cho toàn bộ đệ tử & tự hồi nhẹ HP Cổng.',
  },
  {
    id: 'elder_herb',
    name: 'Trưởng Lão Linh Dược',
    shortName: 'TL Linh Dược',
    icon: '🌿',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'herb',
    facilityKey: 'herb_garden',
    bonusDesc: 'Tăng sản lượng & tỉ lệ đột biến Linh Thảo quý (+50% nếu đúng sở trường).',
    defenseBuff: 'Rải sương linh thảo làm chậm 35% tốc độ di chuyển kẻ công thành.',
  },
  {
    id: 'elder_guardian',
    name: 'Trưởng Lão Hộ Pháp',
    shortName: 'TL Hộ Pháp',
    icon: '🛡️',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'combat',
    facilityKey: 'guardian_tower',
    bonusDesc: 'Tăng +25% HP Cổng Chính & sức chống chịu Hộ Sơn Trận (+50% nếu đúng sở trường).',
    defenseBuff: 'Chỉ huy toàn bộ đệ tử lao ra cổng; tăng +18% công kích đệ tử.',
  },
  {
    id: 'elder_enforcement',
    name: 'Trưởng Lão Chấp Pháp Đường',
    shortName: 'TL Chấp Pháp',
    icon: '⚔️',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'law',
    facilityKey: 'enforcement_hall',
    bonusDesc: 'Tuần tra 4 tầng, tăng +25% sát thương & khống chế kẻ xâm nhập.',
    defenseBuff: 'Đòn đánh của Trưởng Lão gây choáng/làm chậm mạnh kẻ xâm nhập.',
  },
  {
    id: 'elder_law',
    name: 'Trưởng Lão Chấp Pháp Luật',
    shortName: 'TL Pháp Luật',
    icon: '⚖️',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'law',
    facilityKey: 'enforcement_hall',
    bonusDesc: 'Tăng trung thành định kỳ, kỷ luật tăng +15% năng suất toàn Sơn Môn & miễn giảm sĩ khí.',
    defenseBuff: 'Toàn thể đệ tử miễn nhiễm sợ hãi/giảm sĩ khí khi bị công thành.',
  },
  {
    id: 'instructor',
    name: 'Giáo Tập / Giáo Viên',
    shortName: 'Giáo Tập',
    icon: '🥋',
    maxSlots: 3,
    rankRequired: 'instructor',
    matchSpecialty: 'teaching',
    facilityKey: 'training_ground',
    bonusDesc: '3 suất (Võ Kỹ / Tu Vi / Nghề) giảng đạo tại Diễn Võ Trường giúp đệ tử tăng cấp & cống hiến nhanh.',
    defenseBuff: 'Dẫn đầu tiểu đội Nội Môn dùng 3 kỹ năng bản môn đẩy lùi kẻ địch.',
  },
  {
    id: 'elder_beast',
    name: 'Trưởng Lão Ngự Thú & Nội Vụ',
    shortName: 'TL Ngự Thú',
    icon: '🦊',
    maxSlots: 1,
    rankRequired: 'elder',
    matchSpecialty: 'beast',
    facilityKey: 'beast_ranch',
    bonusDesc: 'Tăng sản lượng Chăn Nuôi + Ao Câu Linh Ngư & tự gom sản vật về Kho Tông Môn (+50% đúng nghề).',
    defenseBuff: 'Hỗ trợ linh thú canh giữ & bảo vệ lối rút vào Mật Thất.',
  },
];

export const SECT_OFFICE_BY_ID = Object.fromEntries(SECT_OFFICE_ROLES.map((r) => [r.id, r]));

// 9 Functional Facilities across the 4-Tier Sect Compound (6 Core Production + 3 Institutional)
export const SECT_FACILITIES = [
  {
    key: 'herb_garden',
    name: 'Vườn Linh Dược',
    shortName: 'Vườn Dược',
    tier: 2,
    sprite: 'sect_herb_garden',
    icon: '🌿',
    specialty: 'herb',
    officeRole: 'elder_herb',
    resourceKey: 'herbs',
    resourceName: 'Linh Thảo',
    basePerHour: 18,
    upgradeBaseCost: 450,
    maxLv: 5,
    interactAction: 'harvest',
    desc: 'Trồng & thu hoạch Linh Thảo trăm/ngàn năm phục vụ Luyện Đan.',
  },
  {
    key: 'alchemy_furnace',
    name: 'Lò Luyện Đan Tông Môn',
    shortName: 'Lò Đan',
    tier: 2,
    sprite: 'sect_alchemy_furnace',
    icon: '🔥',
    specialty: 'alchemy',
    officeRole: 'elder_alchemy',
    resourceKey: 'pills',
    resourceName: 'Linh Đan',
    basePerHour: 10,
    upgradeBaseCost: 600,
    maxLv: 5,
    interactAction: 'alchemy',
    desc: 'Luyện đan tự động theo giờ & mở nhanh Lò Luyện Đan tại Sơn Môn.',
  },
  {
    key: 'blacksmith_forge',
    name: 'Lò Rèn Pháp Khí',
    shortName: 'Lò Rèn',
    tier: 2,
    sprite: 'sect_blacksmith_forge',
    icon: '⚒️',
    specialty: 'forge',
    officeRole: 'elder_forge',
    resourceKey: 'enhance_stones',
    resourceName: 'Đá Cường Hóa',
    basePerHour: 12,
    upgradeBaseCost: 600,
    maxLv: 5,
    interactAction: 'forge',
    desc: 'Sản xuất Đá Cường Hóa & mở nhanh Lò Rèn Pháp Khí cho đồng môn.',
  },
  {
    key: 'fishing_pond',
    name: 'Ao Câu Linh Ngư',
    shortName: 'Ao Câu',
    tier: 2,
    sprite: 'sect_fishing_pond',
    icon: '🎣',
    specialty: 'fishing',
    officeRole: 'elder_beast',
    resourceKey: 'spirit_fish',
    resourceName: 'Linh Ngư',
    basePerHour: 14,
    upgradeBaseCost: 450,
    maxLv: 5,
    interactAction: 'fish',
    desc: 'Câu Linh Ngư quý & thu hoạch thủy sản linh khí định kỳ.',
  },
  {
    key: 'beast_ranch',
    name: 'Khu Chăn Nuôi Linh Thú',
    shortName: 'Chăn Nuôi',
    tier: 2,
    sprite: 'sect_beast_ranch',
    icon: '🦊',
    specialty: 'beast',
    officeRole: 'elder_beast',
    resourceKey: 'beast_cores',
    resourceName: 'Yêu Đan / Trứng Linh',
    basePerHour: 9,
    upgradeBaseCost: 550,
    maxLv: 5,
    interactAction: 'harvest',
    desc: 'Nuôi Linh Thú non thu Yêu Đan & Trứng Linh Thú cho kho tông môn.',
  },
  {
    key: 'training_ground',
    name: 'Khu Luyện Tập (Diễn Võ Trường)',
    shortName: 'Luyện Tập',
    tier: 2,
    sprite: 'sect_training_ground',
    icon: '🥋',
    specialty: 'teaching',
    officeRole: 'instructor',
    resourceKey: 'tu_vi',
    resourceName: 'Tu Vi Tích Lũy',
    basePerHour: 120,
    upgradeBaseCost: 500,
    maxLv: 5,
    interactAction: 'train',
    desc: 'Đệ tử & người chơi đứng luyện công tăng EXP nhanh hơn cùng Giáo Tập.',
  },
  {
    key: 'scripture_pavilion',
    name: 'Tàng Kinh Các',
    shortName: 'Tàng Kinh',
    tier: 3,
    sprite: 'sect_library_pavilion',
    icon: '📜',
    specialty: 'scripture',
    officeRole: 'elder_scripture',
    resourceKey: 'contribution',
    resourceName: 'Điểm Tông Môn',
    basePerHour: 24,
    upgradeBaseCost: 700,
    maxLv: 5,
    interactAction: 'harvest',
    desc: 'Lưu trữ bí kíp & nghiên cứu tâm pháp tại Tầng 3 Trưởng Lão Viện.',
  },
  {
    key: 'enforcement_hall',
    name: 'Chấp Pháp Đường',
    shortName: 'Chấp Pháp',
    tier: 3,
    sprite: 'sect_enforcement_hall',
    icon: '⚖️',
    specialty: 'law',
    officeRole: 'elder_enforcement',
    resourceKey: 'gold',
    resourceName: 'Thuế Linh Thạch',
    basePerHour: 65,
    upgradeBaseCost: 750,
    maxLv: 5,
    interactAction: 'harvest',
    desc: 'Giữ kỷ cương tông môn, tăng năng suất & chỉ huy tuần tra diệt địch.',
  },
  {
    key: 'guardian_tower',
    name: 'Tháp Canh Hộ Pháp',
    shortName: 'Hộ Pháp',
    tier: 1,
    sprite: 'sect_watchtower',
    icon: '🛡️',
    specialty: 'combat',
    officeRole: 'elder_guardian',
    resourceKey: 'gold',
    resourceName: 'Linh Thạch Hộ Trận',
    basePerHour: 45,
    upgradeBaseCost: 800,
    maxLv: 5,
    interactAction: 'harvest',
    desc: 'Gia cố Hộ Sơn Trận & tăng HP Cổng Chính khi bị công thành.',
  },
];

export const SECT_FACILITY_BY_KEY = Object.fromEntries(SECT_FACILITIES.map((f) => [f.key, f]));

// Visual Layer Dictionaries (combinatorial space >> 300, strictly 0 collisions!)
const SURNAMES = [
  'Lâm', 'Trần', 'Mộ', 'Hàn', 'Bạch', 'Tô', 'Diệp', 'Lục', 'Sở', 'Thẩm',
  'Vân', 'Tiêu', 'Cố', 'Tần', 'Lý', 'Ninh', 'Phương', 'Chu', 'Triệu', 'Ngụy',
  'Khương', 'Vũ', 'Hạ', 'Tạ', 'Đường', 'Hoa', 'Giang', 'Lạc', 'Tống', 'Vương',
];
const MALE_GIVEN = [
  'Thanh Phong', 'Vô Kỵ', 'Tử Hiên', 'Hạo Thiên', 'Minh Nhật', 'Trường An', 'Kinh Hồng', 'Huyền Vũ', 'Ngạo Thiên', 'Lăng Tiêu',
  'Phong Trần', 'Kiếm Tâm', 'Thiên Hành', 'Mặc Ngôn', 'Đình Phong', 'Vân Phi', 'Tĩnh Hải', 'Cửu Ca', 'Chiêu Dương', 'Hoài Nam',
  'Nhất Kiếm', 'Tử Dạ', 'Thừa Phong', 'Khởi Minh', 'Đạo Nhiên', 'Huyền Minh', 'Thế Kiệt', 'Trọng Nghĩa', 'Dật Phàm', 'Khánh Huy',
];
const FEMALE_GIVEN = [
  'Nhược Thủy', 'Thanh Tuyết', 'Bích Dao', 'Linh Nhi', 'Tử Yến', 'Huyền Nguyệt', 'Ngọc Mai', 'Vân Thường', 'Sở Khanh', 'Mộng Dao',
  'Khuynh Thành', 'Tố Tâm', 'Lạc Tuyết', 'Cẩm Tú', 'Minh Châu', 'Hồng Lăng', 'Tịnh Văn', 'Ngưng Sương', 'Yên Nhiên', 'Thanh Hà',
  'Thu Thủy', 'Mỹ Ngọc', 'Uyển Nhi', 'Linh San', 'Điệp Y', 'Tử Hàm', 'Băng Tâm', 'Lan Hương', 'Kỳ Duyên', 'Tú Anh',
];

const SKIN_TONES = ['#F6D5B0', '#EBC196', '#DFAC7C', '#FDE3C8', '#D69E6E'];
const HAIR_STYLES = [
  'topknot', 'high_bun', 'twin_buns', 'long_loose', 'ponytail', 'braid_side',
  'crown_knot', 'martial_wrap', 'half_up', 'scholar_bun', 'warrior_spike', 'ribbon_flow',
];
const HAIR_COLORS = [
  '#1A1614', '#2C221E', '#3D2B1F', '#1E2A38', '#4A2511',
  '#5C4838', '#23192D', '#6E5A4B', '#9CA3AF', '#3B1822',
];
const FACE_EXPRS = ['calm', 'determined', 'cheerful', 'stoic', 'curious', 'fierce'];
const ROBE_STYLES = [
  'taoist_classic', 'swordsman_trim', 'alchemist_apron', 'smith_vest', 'scholar_wide',
  'guard_armor', 'beast_fur', 'bamboo_cloak', 'cloud_sash', 'imperial_trim',
];
const ROBE_PRIMARY = [
  '#1E5631', '#1B4965', '#7C2D12', '#5B21B6', '#854D0E',
  '#0F766E', '#991B1B', '#374151', '#4D7C0F', '#1E3A8A',
  '#9A3412', '#6B21A8',
];
const ROBE_TRIM = [
  '#F5C451', '#E2E8F0', '#FDE68A', '#6EE7B7', '#FCA5A5',
  '#93C5FD', '#FDBA74', '#DDD6FE',
];
const BACK_ACCESSORIES = [
  'cloth_sword', 'wine_gourd', 'herb_basket', 'folding_fan',
  'bamboo_scroll', 'law_tablet', 'smith_hammer', 'fishing_rod', 'none',
];
const HEADGEARS = [
  'wood_pin', 'forehead_band', 'taoist_crown', 'straw_hat',
  'law_cap', 'jade_hairpin', 'cloth_tie', 'none',
];
const AURA_TINTS = [
  '#69F0AE', '#60A5FA', '#F59E0B', '#F87171', '#C084FC', '#2DD4BF', '#FBBF24', '#A7F3D0',
];
const PERSONALITIES = ['Siêng Năng', 'Nghiêm Khắc', 'Vui Vẻ', 'Trầm Tĩnh', 'Cẩn Trọng', 'Nhiệt Huyết'];

const AMBIENT_LINES_BY_SPEC = {
  herb: [
    'Luống Linh Thảo hôm nay tươi tốt lạ thường!',
    'Tưới thêm Linh Thủy để cỏ sớm kết nụ.',
    'Cẩn thận cỏ dại lấn mất gốc Bách Niên Thảo.',
    'Hương linh dược thơm ngát cả Đệ Tử Viện!',
  ],
  alchemy: [
    'Mẻ Trúc Cơ Đan sắp thành rồi, giữ vững lửa!',
    'Khống hỏa đều tay kẻo mẻ đan hóa tro.',
    'Lò đồng hôm nay tụ hỏa cực kỳ ổn định!',
    'Sắp xuất lò thêm chục viên Hồi Huyết Đan.',
  ],
  forge: [
    'Búa này rèn thêm ba lượt nữa mới đủ độ!',
    'Keng! Phôi kiếm này ánh thép sắc bén quá!',
    'Quạt bễ mạnh lên, lửa lò phải đỏ rực!',
    'Gia cố thêm đá huyền thiết cho Cổng Sơn Môn.',
  ],
  fishing: [
    'Cá linh hôm nay cắn câu mạnh quá!',
    'Suỵt, có con Kim Lý vừa lượn dưới lá sen!',
    'Ngồi câu cá ven ao tâm cảnh thật bình an.',
    'Thêm một giỏ Linh Ngư cho kho tông môn!',
  ],
  beast: [
    'Ngoan nào tiểu Linh Hồ, đến giờ ăn rồi!',
    'Ổ trứng linh thú hôm nay ấm áp hẳn lên.',
    'Lũ linh thú con lớn nhanh như thổi!',
    'Chải lông sạch sẽ cho đàn thú hộ sơn.',
  ],
  combat: [
    'Hộ Sơn Trận ổn định, không kẻ nào lọt qua được!',
    'Đứng gác Cổng Chính, tinh thần cảnh giác cao độ!',
    'Hễ có kẻ xâm phạm, lập tức xuất kiếm nghênh chiến!',
    'Kiểm tra lại kết giới vòng ngoài Tầng 1.',
  ],
  law: [
    'Kỷ luật nghiêm minh thì Sơn Môn mới hưng thịnh!',
    'Tuần tra quanh viện, tuyệt đối không lơ là.',
    'Ai vi phạm môn quy lập tức trình Chấp Pháp Đường!',
    'Giữ vững trật tự 4 tầng địa phận tông môn.',
  ],
  scripture: [
    'Quyển cổ phổ này ghi chép kiếm ý thật tinh diệu.',
    'Phơi sách chống ẩm cho Tàng Kinh Các.',
    'Ghi chép lại tâm đắc tu luyện cho hậu bối.',
    'Tâm pháp bản môn càng đọc càng thấu triệt.',
  ],
  teaching: [
    'Đệ tử Ngoại Môn giữ vững tấn pháp!',
    'Hơi thở đều đặn, dồn linh khí ra đầu mũi kiếm!',
    'Tập thêm mười lượt quyền cước nữa rồi nghỉ!',
    'Khá lắm! Bộ pháp của các ngươi tiến bộ rõ rệt!',
  ],
};

function build300Templates() {
  const templates = [];
  const usedNames = new Set();
  const usedSignatures = new Set();

  for (let i = 0; i < 300; i++) {
    const num = i + 1;
    const id = `disciple_tpl_${String(num).padStart(3, '0')}`;
    const gender = i % 2 === 0 ? 'male' : 'female';
    const specKey = SECT_SPECIALTY_KEYS[i % SECT_SPECIALTY_KEYS.length];
    const spec = SECT_SPECIALTIES[specKey];

    // Deterministic unique Vietnamese Xianxia full name (30 surnames x 30 given = 900 >> 300)
    const givenPool = gender === 'male' ? MALE_GIVEN : FEMALE_GIVEN;
    let sIdx = (i * 7 + Math.floor(i / 10)) % SURNAMES.length;
    let gIdx = (i * 11 + Math.floor(i / 30) * 3) % givenPool.length;
    let name = `${SURNAMES[sIdx]} ${givenPool[gIdx]}`;
    let guard = 0;
    while (usedNames.has(name) && guard < 1000) {
      gIdx = (gIdx + 1) % givenPool.length;
      if (gIdx === 0) sIdx = (sIdx + 1) % SURNAMES.length;
      name = `${SURNAMES[sIdx]} ${givenPool[gIdx]}`;
      guard++;
    }
    usedNames.add(name);

    // Deterministic unique multi-layer visualSignature (guaranteed 0 duplicates across all 300!)
    let skinIdx = i % SKIN_TONES.length;
    let hairStyleIdx = Math.floor(i / 5) % HAIR_STYLES.length;
    let hairColIdx = (i * 3 + Math.floor(i / 12)) % HAIR_COLORS.length;
    let faceIdx = (i * 5) % FACE_EXPRS.length;
    let robeStyleIdx = (i * 7 + Math.floor(i / 9)) % ROBE_STYLES.length;
    let robePrimIdx = (i * 5 + Math.floor(i / 25)) % ROBE_PRIMARY.length;
    let robeTrimIdx = (i * 3) % ROBE_TRIM.length;
    let backIdx = (i + (specKey === 'herb' ? 2 : specKey === 'forge' ? 6 : specKey === 'fishing' ? 7 : 0)) % BACK_ACCESSORIES.length;
    let headIdx = Math.floor(i / 3) % HEADGEARS.length;
    let auraIdx = (i * 2 + Math.floor(i / 15)) % AURA_TINTS.length;

    const makeSig = () => [
      gender[0], skinIdx, hairStyleIdx, hairColIdx, faceIdx,
      robeStyleIdx, robePrimIdx, robeTrimIdx, backIdx, headIdx, auraIdx,
    ].join('-');

    let visualSignature = makeSig();
    while (usedSignatures.has(visualSignature)) {
      hairColIdx = (hairColIdx + 1) % HAIR_COLORS.length;
      robeTrimIdx = (robeTrimIdx + 1) % ROBE_TRIM.length;
      visualSignature = makeSig();
    }
    usedSignatures.add(visualSignature);

    const personality = PERSONALITIES[i % PERSONALITIES.length];
    const lines = AMBIENT_LINES_BY_SPEC[specKey] || AMBIENT_LINES_BY_SPEC.teaching;
    const baseLv = 8 + (i % 20);
    const qualityTier = (i % 17 === 0) ? 'thanh' : (i % 7 === 0) ? 'thien' : (i % 3 === 0) ? 'linh' : 'pham';

    templates.push({
      id,
      templateIndex: num,
      name,
      gender,
      specialty: specKey,
      defaultZone: spec.facility,
      personality,
      quality: qualityTier,
      baseLv,
      visualSignature,
      appearance: {
        gender,
        skinTone: SKIN_TONES[skinIdx],
        hairStyle: HAIR_STYLES[hairStyleIdx],
        hairColor: HAIR_COLORS[hairColIdx],
        faceExpr: FACE_EXPRS[faceIdx],
        robeStyle: ROBE_STYLES[robeStyleIdx],
        robePrimaryColor: ROBE_PRIMARY[robePrimIdx],
        robeTrimColor: ROBE_TRIM[robeTrimIdx],
        backAccessory: BACK_ACCESSORIES[backIdx],
        headgear: HEADGEARS[headIdx],
        auraTint: AURA_TINTS[auraIdx],
      },
      ambientLines: [
        lines[i % lines.length],
        lines[(i + 1) % lines.length],
      ],
    });
  }

  return templates;
}

export const SECT_DISCIPLES_300 = Object.freeze(build300Templates());
export const SECT_DISCIPLE_300_BY_ID = Object.freeze(
  Object.fromEntries(SECT_DISCIPLES_300.map((t) => [t.id, t]))
);

export function getDiscipleTemplate(templateId) {
  if (!templateId) return SECT_DISCIPLES_300[0];
  if (SECT_DISCIPLE_300_BY_ID[templateId]) return SECT_DISCIPLE_300_BY_ID[templateId];
  const n = parseInt(String(templateId).replace(/\D/g, ''), 10);
  if (Number.isFinite(n) && n >= 1 && n <= 300) return SECT_DISCIPLES_300[n - 1];
  return SECT_DISCIPLES_300[0];
}

/**
 * Picks a random template from the 300-template pool NOT already used in this sect.
 */
export function pickUnusedDiscipleTemplate(existingDisciples = [], preferredSpecialty = null, rng = Math.random) {
  const used = new Set((existingDisciples || []).map((d) => String(d.templateId || '')));
  let pool = SECT_DISCIPLES_300.filter((t) => !used.has(t.id));
  if (pool.length === 0) pool = [...SECT_DISCIPLES_300];
  if (preferredSpecialty) {
    const specPool = pool.filter((t) => t.specialty === preferredSpecialty);
    if (specPool.length > 0) pool = specPool;
  }
  const idx = Math.floor(rng() * pool.length) % pool.length;
  return pool[idx];
}

/**
 * Generates 5 starter living disciples (distinct templates across key production facilities)
 * so a newly claimed Open-World Sect immediately feels alive and bustling!
 */
export function createStarterSectDisciples(seedOffset = 0) {
  const starterSpecs = ['herb', 'alchemy', 'forge', 'fishing', 'teaching'];
  const picked = [];
  for (let i = 0; i < starterSpecs.length; i++) {
    const spec = starterSpecs[i];
    const matches = SECT_DISCIPLES_300.filter((t) => t.specialty === spec && !picked.some((p) => p.templateId === t.id));
    const tpl = matches[(seedOffset + i * 3) % matches.length] || SECT_DISCIPLES_300[i];
    picked.push({
      id: `sd_${Date.now().toString(36)}_${i}_${tpl.templateIndex}`,
      templateId: tpl.id,
      name: tpl.name,
      rank: i === 4 ? 'inner' : 'outer',
      officeRole: null,
      specialty: tpl.specialty,
      level: tpl.baseLv,
      loyalty: 70,
      contribution: 120,
      assignedZone: tpl.defaultZone,
    });
  }
  return picked;
}
