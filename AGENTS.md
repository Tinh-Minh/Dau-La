# Quy Tắc Kiểm Chứng & Phòng Lỗi Dự Án "Đấu Tu Đại Lục"

Các quy tắc này áp dụng bắt buộc cho mọi lượt phát triển, sửa lỗi và kiểm định trong dự án `dau-tu-dai-luc`:

## 1. Đọc mã nguồn thật trước khi kết luận lỗi
- Không tin ghi chú cũ hoặc bản tóm tắt trước đó để báo lỗi API/thiếu hàm.
- Trước khi kết luận lỗi hay sửa code, bắt buộc đọc trực tiếp file hiện tại hoặc chạy grep xác minh trên mã nguồn.

## 2. Đối chiếu trực tiếp bảng ID gốc (`worldData.js`, `items.js`)
- Mọi bảng ánh xạ theo vùng, vật phẩm, phẩm chất hoặc loại trang bị phải import hoặc đối chiếu trực tiếp từ `js/config/worldData.js` và `js/config/items.js` — tuyệt đối không tự gõ tên/ID theo trí nhớ.
- Với các mốc xếp hạng có giá trị hợp lệ bằng `0` (ví dụ `waste`), luôn dùng toán tử `??` thay vì `||`.

## 3. Giao dịch an toàn (Transaction Safety)
- Trong mọi luồng mua/bán, đấu giá, chuộc đồ cầm cố, chế tạo hay nhận thưởng: **bắt buộc kiểm tra chỗ trống túi đồ (`MAX_BAG`) và điều kiện khóa (`isDivineUnique`, `equipped`) *trước* khi trừ vàng/nguyên liệu hoặc đổi trạng thái**.

## 4. Kiểm chứng kép sau mỗi đợt
- Sau mỗi đợt thay đổi:
  1. Chạy `node --check` trên các file JS đã sửa/tạo.
  2. Chạy unit test cho logic nghiệp vụ mới/sửa.
  3. Test trực tiếp trên trình duyệt Chrome (`http://localhost:8080`), kiểm tra `scrollWidth <= clientWidth` cho modal UI, xác nhận **0 lỗi Console** và **0 lỗi 404/mạng**.
- Ghi toàn bộ thay đổi vào `dau-tu-dai-luc-mo-ta.md` trước khi bàn giao.

## 5. Luôn trả link test trực tiếp sau khi hoàn thành tác vụ
- Trước khi kết thúc mọi lượt chỉnh sửa game, phải kiểm tra/khởi chạy local HTTP server nền (ưu tiên cổng `8080`, nếu bận thì chọn cổng trống khác), xác nhận server đang phản hồi HTTP `200`, và in nổi bật ở cuối báo cáo đúng 1 link bấm trực tiếp vào game kèm tham số phá cache (ví dụ: `http://localhost:8080/game.html?t=<timestamp>`) để người dùng click mở trình duyệt test ngay mà không cần tự tìm hay chạy lại server.

## LUẬT KIẾN TRÚC BẤT BIẾN: 100% SERVER-AUTHORITATIVE (ZERO CHROME/CLIENT DEPENDENCE)
- **CẤM TUYỆT ĐỐI** sinh quái phó bản, Boss Tầng, Boss Thế Giới dùng chung, vật phẩm rơi hiếm, tầng phó bản hay công trình thế giới bằng `Math.random()` hay RAM cục bộ của trình duyệt.
- **CẤM TUYỆT ĐỐI** cơ chế bầu 1 máy Chrome/Client làm Host/Leader quản lý quái, trừ máu quái, hồi sinh hay chuyển tầng phó bản. Client (Chrome, Safari, APK, EXE) chỉ là lớp hiển thị (`Renderer`) + gửi ý định thao tác (`Input Intent`).
- Mọi trạng thái thế giới chung (HP quái/Boss, chết/hồi sinh, chuyển tầng phó bản, sĩ số vào/ra, điểm cống hiến, thưởng rương, rơi kỹ năng hiếm `0.1%`, đồng hồ sự kiện, sở hữu đất Sơn Môn, giao dịch 1-1, tổ đội, PvP) **bắt buộc do Server Supabase xử lý nguyên tử qua RPC `SECURITY DEFINER` và đồng bộ Realtime giống hệt nhau về mọi thiết bị**.
