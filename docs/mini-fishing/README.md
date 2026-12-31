# Mini Fishing: bộ đặc tả cho Agent

Mini game câu cá góc nhìn thứ nhất, phong cách Cozy Stylized 3D, thêm vào **Tomato** (https://tomato-theta-livid.vercel.app/) tại đường dẫn **`/games/mini-fishing`**.

> Linh hồn trò chơi: người chơi có cảm giác đang ngồi trước một hồ nước yên bình, nhìn phao trôi theo sóng và hồi hộp khi nó bất ngờ chìm xuống. Mọi quyết định thiết kế phải phục vụ điều này.

## 1. Bối cảnh trang hiện tại

Quan sát từ bên ngoài ngày 30/12/2026. **Agent phải xác minh lại trong codebase.**

- Tomato là mạng xã hội, deploy trên Vercel.
- `/` chuyển sang `/login` khi chưa đăng nhập; có đăng ký và quên mật khẩu.
- Có chuyển ngôn ngữ VI / EN.
- Có Sentry.
- Nhiều dấu hiệu là Next.js (chưa xác nhận).

### Đã chốt ngày 30/12/2026 (không hỏi lại)

- **Model 3D** (cần, phao, cá, cây): dựng bằng code, bổ sung asset CC0 khi cần.
- **Điện thoại:** chơi màn hình dọc.
- **Quyền chơi:** chỉ người đã đăng nhập Tomato.

## 2. Thứ tự đọc

| File | Nội dung |
|---|---|
| `00-mo-ta-goc.md` | Mô tả gốc của chủ dự án (nguồn sự thật) |
| `01-san-pham.md` | Trải nghiệm, phạm vi, màn hình, nhật kí, ngôn ngữ |
| `02-gameplay.md` | Máy trạng thái, luật nút, xác suất, tình huống biên |
| `03-du-lieu.md` | Loài, mồi, cấu hình cân bằng, lưu trữ |
| `04-hinh-anh-am-thanh.md` | Bố cục, màu, mặt nước, chuyển động, âm thanh, asset |
| `05-ky-thuat.md` | Khảo sát codebase, stack, kiến trúc, hiệu năng, kiểm thử |
| `06-lo-trinh-nghiem-thu.md` | Giai đoạn, tiêu chí nghiệm thu, câu hỏi còn mở |

## 3. Khi có mâu thuẫn

1. Quyết định của chủ dự án trong hội thoại hoặc trong `PLAN.md` đã duyệt.
2. `00-mo-ta-goc.md`.
3. Các file `01`–`06`.

Ngoại lệ đã biết: mô tả gốc ghi thời gian chờ trung bình khoảng 3 phút 15 giây, nhưng tính đúng với 0,5%/giây là **3 phút 20 giây**. Giữ xác suất 0,5%.

Nếu codebase không khớp đặc tả (ví dụ không dùng React), hãy báo và hỏi, không tự chọn.

## 4. Nhãn dùng trong tài liệu

- Không nhãn: lấy từ mô tả gốc, hoặc là chi tiết hóa trực tiếp của nó.
- **[BỔ SUNG]**: đề xuất thêm ngoài mô tả gốc. Chủ dự án có quyền bỏ khi duyệt kế hoạch.
- **[CẦN CHỐT]**: cần chủ dự án quyết định. Có sẵn phương án mặc định.

Các con số như thời lượng animation, bảng màu, chỉ số loài và ngân sách hiệu năng là **giá trị khởi điểm**, được tinh chỉnh sau khi chơi thử và phải nằm trong file cấu hình.

## 5. Luật bắt buộc

- **R1.** Camera góc nhìn thứ nhất, cố định. Không góc nhìn thứ ba, không nhân vật toàn thân, không nhìn từ trên xuống, không isometric, không camera bay quanh.
- **R2.** Khi phao ở dưới nước chỉ có đúng một nút: **KÉO CẦN**.
- **R3.** Khi cá cắn: không chữ, không thanh lực, không icon, không đổi nút hay giao diện. Tín hiệu chỉ gồm phao, dây, cần, nước và âm thanh. Không rung máy **[BỔ SUNG]**.
- **R4.** Không có bảng hay popup kết quả sau khi câu.
- **R5.** Không: điều khiển đi lại, thế giới mở, multiplayer, thanh máu, minigame kéo cá, chiến đấu với cá, hướng dẫn khi cá cắn.
- **R6.** Làm thật tốt **một** hồ câu. Không thêm bản đồ, loài hay tính năng khi camera, mặt nước và cảm giác kéo cần chưa đạt.
- **R7.** Không làm hỏng hay làm chậm phần còn lại của Tomato.

## 6. Định nghĩa "hoàn thành" cho mỗi giai đoạn

- Lint, type-check, unit test và build đều qua.
- Tiêu chí nghiệm thu trong `06` đạt, kèm bằng chứng (ảnh, video hoặc kết quả test).
- Không có lỗi hay cảnh báo mới trong console.
- Điều gì chưa kiểm chứng được (ví dụ FPS trên máy thật) phải nói rõ.
- Chủ dự án đã duyệt.

## 7. Danh sách đề xuất [BỔ SUNG] (để duyệt nhanh)

| # | Đề xuất | Lý do |
|---|---|---|
| B1 | Tạm dừng game khi tab ẩn hoặc khóa màn hình | Tránh cá cắn khi người chơi không nhìn |
| B2 | Giữ màn hình sáng khi đang chờ cá | Chờ trung bình hơn 3 phút, điện thoại sẽ tự tắt màn hình |
| B3 | Tách nhật kí theo tài khoản | Tomato có đăng nhập; một máy có thể nhiều người dùng |
| B4 | Game theo ngôn ngữ VI/EN của Tomato | Đồng nhất với trang |
| B5 | Phao dạ quang ban đêm | Dễ nhìn, đúng kiểu câu đêm |
| B6 | Bối cảnh hồ quê Việt Nam (tre, lau sậy, hoa súng) và cần câu có máy ở góc dưới phải, không có bàn tay | Khớp với chủ đề loài nước ngọt Việt Nam; giữ góc nhìn thoáng theo quyết định đã chốt ở GĐ 1 |
| B7 | Chuyển cảnh mượt giữa các buổi | Tránh đổi màu đột ngột |
| B8 | Nút bật/tắt âm thanh trong Cài đặt | Phép lịch sự tối thiểu trên web |
| B9 | Tham số debug (chỉ dev/preview) | Không thể kiểm thử nếu lần nào cũng chờ vài phút |
| B10 | Phím Space/Enter trên desktop | Tiện và dễ tiếp cận |
| B11 | Ẩn lối vào game cho đến khi được duyệt | An toàn khi phát hành |
| B12 | Cá nặng làm cần cong hơn khi kéo | Cảm nhận được cỡ cá mà không cần giao diện |
| B13 | Điện thoại xoay ngang thì nhắc xoay dọc và tạm dừng | Game dựng cho màn dọc; tạm dừng để không lỡ cá |
