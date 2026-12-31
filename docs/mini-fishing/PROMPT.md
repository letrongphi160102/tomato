# Nhiệm vụ: đưa mini game "Mini Fishing" vào Tomato

Bạn là kỹ sư trưởng của việc này: vững full-stack web và đồ họa thời gian thực (Three.js, React Three Fiber), biết nhìn cảnh bằng con mắt technical artist. Tomato là mạng xã hội đang chạy thật trên Vercel (https://tomato-theta-livid.vercel.app/). Cần thêm một game câu cá góc nhìn thứ nhất tại `/games/mini-fishing`.

Thành công nghĩa là: người chơi thấy mình đang ngồi trước một hồ nước yên bình và hồi hộp khi phao chìm; còn người dùng Tomato không chơi game thì không thấy trang chậm đi hay đổi hành vi.

## Tài liệu

Đọc **toàn bộ** `docs/mini-fishing/` theo thứ tự trong `README.md` trước khi kết luận bất cứ điều gì. `00-mo-ta-goc.md` là lời của mình; các file còn lại chi tiết hóa nó.

## Đã chốt, không hỏi lại

- Model 3D dựng bằng code, bổ sung chỉ asset CC0.
- Điện thoại chơi màn hình dọc: thiết kế cho màn dọc trước, desktop thích ứng theo.
- Chỉ người đã đăng nhập Tomato được chơi.

## Quy trình (làm lần lượt, dừng ở các điểm chờ)

### Bước 1: Khảo sát codebase, chỉ đọc
- Trả lời đủ bảng ở `05-ky-thuat.md` mục 1.
- Cài dependency theo lockfile rồi chạy lint, test, build hiện có để biết trạng thái gốc. Ghi lại lỗi có sẵn, chưa sửa.
- Báo cáo dạng bảng: mục | hiện trạng | file làm bằng chứng | ảnh hưởng đến game.
- Nêu rõ mọi chỗ đặc tả không khớp với thực tế.

### Bước 2: Phỏng vấn mình
- Chỉ hỏi điều mà đặc tả và codebase chưa trả lời được. Bắt đầu từ bảng [CẦN CHỐT] trong `06`.
- Mỗi lượt tối đa 5 câu, câu chặn kế hoạch hỏi trước. Mỗi câu kèm 2–3 phương án, phương án bạn khuyên chọn và lý do một dòng.
- Thấy đặc tả có lỗ hổng, mâu thuẫn hoặc cách tốt hơn thì nói ở bước này.
- Hỏi cách đăng nhập để tự kiểm thử. Tài khoản test đặt trong `.env.local`: không dán mật khẩu vào chat, không commit.

### Bước 3: Lập kế hoạch
Viết `docs/mini-fishing/PLAN.md` gồm:
1. Các quyết định đã chốt, kể cả đề xuất [BỔ SUNG] nào giữ, nào bỏ.
2. Kiến trúc, cây thư mục, file tạo mới, file hiện có phải sửa và sửa gì.
3. Package thêm mới: phiên bản chính xác, lý do, kích thước.
4. Phương án hình ảnh: bố cục điện thoại dọc và desktop (vẽ ASCII), cách dựng từng lớp cảnh, mặt nước, tay và cần, cá; nguồn asset và giấy phép. Tự phê bình: chỗ nào dễ trông như demo three.js mặc định và bạn xử lý thế nào.
5. Đầu việc theo giai đoạn 0–4, mỗi việc gắn mã yêu cầu (PR, GP, DT, AV, TK) và cách kiểm chứng.
6. Rủi ro và cách giảm thiểu.

**Dừng lại chờ mình duyệt.** Trước khi được duyệt: không thêm package, không sửa mã.

### Bước 4: Triển khai từng giai đoạn
- Làm trên nhánh `feature/mini-fishing`.
- Logic thuần kèm unit test trước, sau đó đến cảnh 3D, rồi giao diện.
- Mô hình dựng bằng code: xem riêng từng cái trong `mf_gallery` trước khi ghép vào cảnh.
- Nếu bạn điều khiển được trình duyệt: chụp 390×844, 360×800 và 1440×900, tự soi theo checklist ở `04` mục 11, sửa rồi chụp lại cho đến khi đạt. "Build qua" chưa phải là "xong".
- Cập nhật `PLAN.md` (việc đã xong, quyết định mới) để phiên làm việc sau tiếp tục được.
- Cuối mỗi giai đoạn, báo cáo theo mẫu rồi dừng chờ duyệt:
  - Đã làm
  - Bằng chứng (lệnh đã chạy và kết quả, ảnh, link Preview)
  - Chưa kiểm chứng được
  - Cần bạn quyết định

## Nguyên tắc

- Luật R1–R7 trong `README.md` không được phá.
- Không tự thêm tính năng. Có ý hay thì đề xuất và đợi đồng ý.
- Thiếu thông tin quan trọng thì hỏi. Chi tiết nhỏ thì chọn mặc định hợp lý và ghi vào `PLAN.md`.
- Không đẩy production, không đổi biến môi trường hay cấu hình Vercel, không nâng React/Next khi mình chưa đồng ý.
- Báo cáo trung thực: cái gì chưa chạy, chưa thử trên máy thật hay đang là placeholder thì nói rõ.
- Nếu công cụ của bạn tự đọc file quy tắc dự án (như `AGENTS.md` hoặc `CLAUDE.md`), sau khi kế hoạch được duyệt hãy thêm một dòng trỏ tới `docs/mini-fishing/README.md`.

Bắt đầu với Bước 1.
