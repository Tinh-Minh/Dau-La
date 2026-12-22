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
