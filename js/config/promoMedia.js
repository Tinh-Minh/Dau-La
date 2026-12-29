// Centralized Promo & Cover Media Registry for Đấu Tu Đại Lục
// Shared across Login Screen (game.html), App OTA Updater Splash (desktop/ & mobile/), and Official App Download Page (index.html).

export const DEFAULT_HERO_COVER_PATH = 'assets/promo/cover_do_kiep_phi_thang.jpg';
export const DEFAULT_HERO_COVER_WEBP = 'assets/promo/cover_do_kiep_phi_thang.webp';

export const PROMO_SLIDESHOW_INTERVAL_MS = 5000;

export const PROMO_MEDIA_LIST = Object.freeze([
  Object.freeze({
    id: 'do_kiep_phi_thang',
    isHeroCover: true,
    path: 'assets/promo/cover_do_kiep_phi_thang.jpg',
    webpPath: 'assets/promo/cover_do_kiep_phi_thang.webp',
    title: 'Độ Kiếp Phi Thăng',
    subtitle: '16 Đại Cảnh Giới · 7 Tầng Tu Luyện · Vượt Thiên Lôi Đột Phá Phi Thăng',
    description: 'Tu luyện từ Luyện Khí đến Thiên Đạo, vượt Cửu Trọng Thiên Kiếp đầy kịch tính cùng 23 môn phái võ học độc bản.',
  }),
  Object.freeze({
    id: 'son_mon_gia_vien',
    isHeroCover: false,
    path: 'assets/promo/promo_son_mon_gia_vien.jpg',
    webpPath: 'assets/promo/promo_son_mon_gia_vien.webp',
    title: 'Sơn Môn & Gia Viên',
    subtitle: 'Khai Tông Lập Phái · Trồng Linh Dược · Nuôi Dạy Đệ Tử & Đạo Lữ',
    description: 'Xây dựng Gia Viên riêng bên hồ sen, kết duyên Đạo Lữ, chiêu mộ Đệ Tử và tranh đoạt lãnh địa Sơn Môn trực tuyến.',
  }),
  Object.freeze({
    id: 'luyen_dan_ren_binh',
    isHeroCover: false,
    path: 'assets/promo/promo_luyen_dan_ren_binh.jpg',
    webpPath: 'assets/promo/promo_luyen_dan_ren_binh.webp',
    title: 'Luyện Đan · Rèn Binh',
    subtitle: '108 Phương Thuốc Đan Dược · 40 Bộ Trang Bị · Đúc Pháp Bảo Thần Khí',
    description: 'Thu thập linh thảo luyện đan đột phá căn cốt, tôi luyện 40 bộ trang bị phối ghép tự do cùng Lò Rèn Tiên Hiệp.',
  }),
  Object.freeze({
    id: 'loi_dai_ty_thi',
    isHeroCover: false,
    path: 'assets/promo/promo_loi_dai_ty_thi.jpg',
    webpPath: 'assets/promo/promo_loi_dai_ty_thi.webp',
    title: 'Lôi Đài · Tỷ Thí',
    subtitle: '23 Môn Phái · 138 Chiêu Thức Độc Bản · Quyết Đấu Tranh Bảng Xếp Hạng',
    description: 'Giao đấu trực tiếp trên Lôi Đài Thiên Thành, kết hợp sát thương thích ứng, chí mạng 2 hệ và kỹ năng né tránh linh hoạt.',
  }),
  Object.freeze({
    id: 'dau_gia_thuong_hoi',
    isHeroCover: false,
    path: 'assets/promo/promo_dau_gia_thuong_hoi.jpg',
    webpPath: 'assets/promo/promo_dau_gia_thuong_hoi.webp',
    title: 'Đấu Giá · Thương Hội',
    subtitle: 'Tụ Bảo Các · Chợ Tự Do · Bày Sạp Hàng · Đấu Giá Liên Máy Chủ',
    description: 'Kinh tế 2 mệnh giá Linh Thạch Hạ Phẩm & Thượng Phẩm vận hành nguyên tử trên máy chủ, giao dịch tự do minh bạch.',
  }),
  Object.freeze({
    id: 'pho_ban_san_boss',
    isHeroCover: false,
    path: 'assets/promo/promo_pho_ban_san_boss.jpg',
    webpPath: 'assets/promo/promo_pho_ban_san_boss.webp',
    title: 'Phó Bản · Săn Boss',
    subtitle: '100 Bí Cảnh 10 Chủ Đề · Đồng Bộ Máy Chủ 100% · Tranh Đoạt Rương Boss',
    description: 'Tổ đội chinh phục 100 Bí Cảnh nhiều tầng, săn Cổ Long Boss Thế Giới và mở Rương Boss cơ hội nhận Kim Cương cùng bí kíp hiếm.',
  }),
  Object.freeze({
    id: 'thanh_thien_gioi',
    isHeroCover: false,
    path: 'assets/promo/promo_thanh_thien_gioi.jpg',
    webpPath: 'assets/promo/promo_thanh_thien_gioi.webp',
    title: 'Thánh Thiên Giới',
    subtitle: 'Ngự Kiếm Khinh Công · Thần Thú Cưỡi Mây · Chinh Phục Cửu Trùng Thiên',
    description: 'Phi thăng bước lên Thánh Thiên Giới bồng lai tiên cảnh, cưỡi thần thú tung hoành giữa biển mây và quần đảo tiên gia.',
  }),
]);

export function getHeroCoverMedia() {
  return PROMO_MEDIA_LIST[0];
}

export function getPromoMediaById(id) {
  return PROMO_MEDIA_LIST.find((m) => m.id === id) || PROMO_MEDIA_LIST[0];
}

export function resolvePromoAssetUrl(relPath, prefix = './') {
  const clean = String(relPath || DEFAULT_HERO_COVER_PATH).replace(/^\.?\//, '');
  if (!prefix) return clean;
  return `${prefix.replace(/\/+$/, '')}/${clean}`;
}
