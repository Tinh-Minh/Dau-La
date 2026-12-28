import { ML, TN, HD, HMT } from './worldData.js';

// Main Story Quests: Part 1 (Ch 1-6) + Part 2 (Ch 7-12) = 13 Main Steps
export const MAIN_QUESTS = [
  // PART 1
  {
    n: 'Săn Sói Hồn Thú', t: 'wolf', k: 3, g: 0, ch: 'Chương 1: Tro Tàn Thanh Vân',
    a: [
      [ML, 'Đêm qua võ hồn của con thức tỉnh... đúng như ta lo. Sói hồn thú kéo đến vì hơi thở của con.'],
      [ML, 'Hãy hạ 3 con ở rừng phía đông. Khi chúng chết sẽ rơi Hồn Hoàn phát sáng — đứng gần bấm E để hấp thụ!'],
      [ML, 'Nếu gặp kẻ khoác áo đen cầm đao, đừng giao chiến. Hắn là Hắc Đao Phủ.'],
    ],
    r: [[ML, 'Tốt lắm! Con đã bắt đầu bước trên con đường hồn sư. Đừng quên hấp thụ Hồn Hoàn tốt hơn khi gặp hồn thú cao niên đại.']],
  },
  {
    n: 'Hái Linh Thảo cho Mộc Lão', t: 'herb', k: 3, g: 1,
    a: [
      [TN, 'Mộc Lão ho ra máu mỗi đêm. Giúp tôi hái 3 cây Linh Thảo phát sáng trong rừng nhé?'],
      [TN, 'Mười năm trước, cha tôi bị một kẻ cầm đao đen giết ngay trước cửa nhà. Tôi chỉ nhớ đôi mắt hắn...'],
    ],
    r: [[TN, 'Cảm ơn anh. Nếu có ngày gặp hắn, xin đừng nương tay.']],
  },
  {
    n: 'Sống sót trước Hắc Đao Phủ', t: 'hd', k: 1, g: 0, ch: 'Chương 2: Bóng Đao',
    a: [
      [ML, 'Khí tức này... hắn tới rồi! Con ra đối mặt, đánh hắn trọng thương thì hắn sẽ rút.'],
      [ML, 'Ta chưa thể nói hết. Hãy sống sót đã.'],
    ],
    r: [
      [ML, 'Con làm được rồi. Ta tặng con 2 bình Đan Hồi Huyết phòng thân.'],
      [ML, 'Hắn tên Lục Uyên, từng là đao phủ của Hồn Điện. Hắn săn con vì thứ con mang trong người.'],
    ],
    rewardPot: 2, rewardGold: 15, reward: { currency: 'ha_pham', amount: 15 },
  },
  {
    n: 'Thiền tại Linh Mạch 8 giây', t: 'vein', k: 8, g: 1, ch: 'Chương 3: Lời Nói Dối',
    a: [[TN, 'Mộc Lão bảo anh ngồi thiền (phím M) trong vòng sáng Linh Mạch. Có gì đó trong người anh đang phát sáng.']],
    r: [
      [ML, 'Dấu ấn Thiên Hồn Bi đã hiện. Con là con trai của Hồn Vương, người bị Hồn Điện sát hại.'],
      [ML, 'Ta là hộ vệ của ngài. Ta phong ấn trí nhớ và giấu con ở Thanh Vân suốt mười năm.'],
      [TN, 'Vậy anh cũng bị lừa như tôi... Nhưng sao Hắc Đao Phủ lại nhắm vào anh?'],
    ],
  },
  {
    n: 'Đánh bại Hắc Y Hồn Sư', t: 'boss', k: 1, g: 0, ch: 'Chương 4: Sứ Giả Hồn Điện',
    a: [
      [ML, 'Hắc Y Hồn Sư ở Núi Sát là sứ giả Hồn Điện, mang thư của Huyền Minh Tử.'],
      [ML, 'Lấy lá thư đó về đây để làm rõ sự thật!'],
    ],
    r: [
      [ML, 'Thư viết: "Để Lục Uyên tàn sát Thanh Vân, rồi đổ tội cho hắn." Chính Huyền Minh Tử ra lệnh!'],
      [TN, 'Vậy kẻ giết cha tôi chỉ là con dao. Còn kẻ cầm dao là Huyền Minh.'],
    ],
    // CỘT MỐC LỚN #1: 5 Linh Thạch Thượng Phẩm (0 Hạ Phẩm!)
    isMilestone: true, rewardGold: 500, reward: { currency: 'thuong_pham', amount: 5 },
  },
  {
    n: 'Đối mặt Hắc Đao Phủ', t: 'duel', k: 1, g: 1, ch: 'Chương 5: Đao Và Lệ',
    a: [
      [TN, 'Tôi vẫn hận hắn. Nhưng tôi muốn nghe hắn nói sự thật.'],
      [TN, 'Hãy tìm hắn và đánh gục hắn. Hắn sẽ lộ mặt.'],
    ],
    r: (state) => state.spared
      ? [[TN, 'Tôi sẽ không tha thứ... nhưng cũng không thể hận một con dao mãi.'], [TN, 'Đi thôi, tôi sẽ đồng hành cùng anh tìm Huyền Minh!']]
      : [[TN, 'Hắn chết rồi... sao lòng tôi vẫn trống rỗng thế này?'], [TN, 'Ít nhất, di vật Hắc Đao Chi Hồn sẽ giúp anh mạnh hơn. Đi cùng tôi nhé!']],
  },
  {
    n: 'Đột phá lên Trúc Cơ (cấp 10)', t: 'lv', k: 10, g: 0, ch: 'Chương 6: Phá Cảnh',
    a: [
      [ML, 'Muốn giải phong ấn Thiên Hồn Bi, con phải vượt qua Thiên Kiếp lên Trúc Cơ.'],
      [ML, 'Ra ngoài Thiên Thành (hoặc đến Bãi Độ Kiếp phía đông nam cổng Đông), đủ tu vi rồi bấm Đột phá!'],
    ],
    r: (state) => state.spared
      ? [[ML, 'Con đã thành Trúc Cơ! Tiểu Nguyệt đã sẵn sàng đồng hành cùng con.'], ['Mở khóa Phần 2', 'Huyền Minh Tử vẫn đang ẩn nấp trong Hồn Điện Tổng Đàn.']]
      : [[ML, 'Con đã thành Trúc Cơ! Lục Uyên đã chết nhưng Hắc Đao Chi Hồn sẽ bảo vệ con.'], ['Mở khóa Phần 2', 'Huyền Minh Tử vẫn đang ẩn nấp trong Hồn Điện Tổng Đàn.']],
    // CỘT MỐC LỚN #2: 6 Linh Thạch Thượng Phẩm (0 Hạ Phẩm!)
    unlockCompTN: true, isMilestone: true, rewardGold: 600, reward: { currency: 'thuong_pham', amount: 6 },
  },

  // PART 2
  {
    n: 'Điều tra tàn dư Hồn Điện (hạ 4 Tà Hồn Sư)', t: 'rival', k: 4, g: 1, ch: 'Chương 7: Manh Mối Hồn Điện',
    a: [
      [TN, 'Em đã gia nhập cùng anh rồi! (Bấm nút 🤝 để đổi chế độ Theo sát / Đứng chờ)'],
      [TN, 'Quân trinh sát Hồn Điện đang lẩn khuất ở Núi Sát và Sa Mạc. Hạ 4 tên để truy ra tọa độ Cổ Mộ Hồn Thú.'],
    ],
    r: [[TN, 'Tìm thấy rồi! Cổng Cổ Mộ Hồn Thú nằm ở rìa Sa Mạc Hỏa Diễm phía đông nam.']],
    rewardGold: 16, reward: { currency: 'ha_pham', amount: 16 },
  },
  {
    n: 'Chinh phục Cổ Mộ Hồn Thú (hạ Cổ Mộ Thú Vương)', t: 'boss_como', k: 1, g: 0, ch: 'Chương 8: Thử Thách Cổ Mộ',
    a: [
      [ML, 'Bước vào cổng Cổ Mộ Hồn Thú để săn hồn thú ngàn năm và đánh bại Cổ Mộ Thú Vương.'],
      [ML, 'Sức mạnh Thiên Hồn Bi tầng 2 bị phong ấn ngay dưới chân nó!'],
    ],
    r: [[ML, 'Phong ấn tầng 2 đã mở! Ta cảm nhận được Hồn Điện sắp có động tĩnh lớn.']],
    rewardGold: 18, reward: { currency: 'ha_pham', amount: 18 }, rewardPot: 3,
  },
  {
    n: 'Đột kích tiền đồn Hồn Điện (hạ 5 địch ở Núi Sát)', t: 'sat_kill', k: 5, g: 1, ch: 'Chương 9: Gặp Lại Quá Khứ',
    a: (state) => state.spared
      ? [[HD, 'Ta đã đợi ngươi ở đây. Muốn giết Huyền Minh thì đừng kéo chân ta!'], [TN, 'Hắn... thực sự quay lại giúp chúng ta sao?']]
      : [[TN, 'Một mình đột kích tiền đồn Hồn Điện sẽ rất nguy hiểm. Tâm ma từ Hắc Đao Chi Hồn đang dâng lên, cẩn thận!']],
    r: (state) => state.spared
      ? [[HD, 'Không tệ. Từ hôm nay, đao của ta theo lệnh ngươi cho tới khi Huyền Minh đền tội!']]
      : [[TN, 'Anh đã chiến thắng tâm ma. Đường đến Hồn Điện Tổng Đàn đã rộng mở.']],
    unlockCompHD: true, rewardGold: 20, reward: { currency: 'ha_pham', amount: 20 },
  },
  {
    n: 'Độ Kiếp lên Kim Đan (cấp 19)', t: 'lv', k: 19, g: 0, ch: 'Chương 10: Thiên Kiếp Kim Đan',
    a: [
      [ML, 'Muốn đối đầu Huyền Minh Tử, con buộc phải vượt Thiên Kiếp lên Kim Đan.'],
      [ML, 'Đạt Kim Đan sẽ mở khóa ô Hồn Hoàn thứ 4 — Tuyệt Kỹ Vạn Năm!'],
    ],
    r: [[ML, 'Kim Đan đã thành! Cổng Hồn Điện Tổng Đàn ở đông bắc Núi Sát đang chờ con.']],
    // CỘT MỐC LỚN #3: 8 Linh Thạch Thượng Phẩm (0 Hạ Phẩm!)
    rewardPot: 3, isMilestone: true, rewardGold: 800, reward: { currency: 'thuong_pham', amount: 8 },
  },
  {
    n: 'Hạ 2 Hộ Pháp Hồn Điện (trong Hồn Điện Tổng Đàn)', t: 'hall_guard', k: 2, g: 0, ch: 'Chương 11: Xâm Nhập Tổng Đàn',
    a: [[ML, 'Vào Bí Cảnh Hồn Điện Tổng Đàn, phá bẫy và hạ 2 tên Hộ Pháp canh cửa điện chính.']],
    r: [[TN, 'Cánh cửa đại điện đã mở... Hắn đang ở ngay phía trước!']],
    rewardGold: 20, reward: { currency: 'ha_pham', amount: 20 },
  },
  {
    n: 'Quyết chiến Huyền Minh Tử', t: 'boss_huyen_minh', k: 1, g: 1, ch: 'Chương 12: Chung Kết Đấu Tu',
    a: [
      [HMT, 'Con trai Hồn Vương... ngươi nghĩ chỉ dựa vào chút tu vi Kim Đan này mà chống lại ta sao?'],
      [TN, 'Cùng nhau kết thúc tất cả hôm nay đi!'],
    ],
    r: (state) => state.spared
      ? [
          [HMT, 'Không... Thiên Hồn Bi... sao lại phản phệ ta...'],
          [HD, 'Mười năm nợ máu, cuối cùng cũng thanh toán xong.'],
          [TN, 'Thiên Thành đã bình yên. Hành trình vạn năm Nguyên Anh của chúng ta mới chỉ bắt đầu!'],
          ['Hết Phần 2 (Kết thúc: Song Đao Hộ Đạo)', 'Chế độ Endgame mở khóa: tiếp tục săn Hồn Hoàn Vạn Năm và chinh phục đỉnh cao Nguyên Anh!'],
        ]
      : [
          [HMT, 'Ngươi... điên rồi... khí tức này giống hệt Hồn Vương!'],
          [TN, 'Huyền Minh đã chết, cả Lục Uyên cũng yên nghỉ. Anh ổn chứ?'],
          [TN, 'Dù thế nào, em vẫn sẽ đi cùng anh đến tận cùng Nguyên Anh.'],
          ['Hết Phần 2 (Kết thúc: Độc Hành Phá Thiên)', 'Chế độ Endgame mở khóa: tiếp tục săn Hồn Hoàn Vạn Năm và chinh phục đỉnh cao Nguyên Anh!'],
        ],
    // CỘT MỐC LỚN #4: 10 Linh Thạch Thượng Phẩm (0 Hạ Phẩm!)
    isMilestone: true, rewardGold: 1000, reward: { currency: 'thuong_pham', amount: 10 }, rewardPot: 5,
  },
];

// 10 Side Quests at Thiên Thành — Strictly 10–20 Linh Thạch Hạ Phẩm (single denomination!)
export const SIDE_QUESTS = [
  { id: 'sq1', name: 'Diệt Sói Rừng Quấy Phá', desc: 'Hạ 5 Sói Hồn Thú bất kỳ', t: 'wolf', k: 5, gold: 10, reward: { currency: 'ha_pham', amount: 10 }, xp: 80, pot: 1 },
  { id: 'sq2', name: 'Thu Thập Thảo Dược', desc: 'Hái 5 cây Linh Thảo ở Rừng Linh Thú', t: 'herb', k: 5, gold: 12, reward: { currency: 'ha_pham', amount: 12 }, xp: 90, pot: 2 },
  { id: 'sq3', name: 'Săn Bọ Cạp Hỏa Diễm', desc: 'Hạ 4 Bọ Cạp ở Sa Mạc', t: 'scorpion', k: 4, gold: 14, reward: { currency: 'ha_pham', amount: 14 }, xp: 130, itemTier: 1 },
  { id: 'sq4', name: 'Thanh Trừng Tà Tu', desc: 'Hạ 3 Tà Hồn Sư ngoài thành', t: 'rival', k: 3, gold: 15, reward: { currency: 'ha_pham', amount: 15 }, xp: 150, itemTier: 2 },
  { id: 'sq5', name: 'Thợ Săn Bách Niên', desc: 'Hạ 3 Hồn Thú từ 100 năm trở lên', t: 'beast_100', k: 3, gold: 16, reward: { currency: 'ha_pham', amount: 16 }, xp: 160, pot: 2 },
  { id: 'sq6', name: 'Hấp Thụ Hồn Hoàn', desc: 'Hấp thụ thành công 2 Hồn Hoàn', t: 'ring_abs', k: 2, gold: 16, reward: { currency: 'ha_pham', amount: 16 }, xp: 180, itemTier: 2 },
  { id: 'sq7', name: 'Tuyết Lang Băng Nguyên', desc: 'Hạ 4 Tuyết Lang ở Băng Nguyên', t: 'snowwolf', k: 4, gold: 18, reward: { currency: 'ha_pham', amount: 18 }, xp: 240, itemTier: 3 },
  { id: 'sq8', name: 'Thợ Săn Thiên Niên', desc: 'Hạ 2 Hồn Thú từ 1.000 năm trở lên', t: 'beast_1000', k: 2, gold: 18, reward: { currency: 'ha_pham', amount: 18 }, xp: 280, pot: 3 },
  { id: 'sq9', name: 'Báu Vật Cổ Mộ', desc: 'Mở 2 Rương Kho Báu trong Bí Cảnh', t: 'chest', k: 2, gold: 20, reward: { currency: 'ha_pham', amount: 20 }, xp: 260, itemTier: 3 },
  { id: 'sq10', name: 'Kẻ Hủy Diệt Vạn Niên', desc: 'Hạ 1 Hồn Thú 10.000 năm trở lên', t: 'beast_10000', k: 1, gold: 20, reward: { currency: 'ha_pham', amount: 20 }, xp: 500, itemTier: 4 },
];
