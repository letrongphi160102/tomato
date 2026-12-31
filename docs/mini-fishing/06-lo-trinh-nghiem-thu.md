# 06. Lộ trình và nghiệm thu

Làm **tuần tự**. Hết mỗi giai đoạn thì dừng, báo cáo và chờ duyệt. Không chuyển giai đoạn khi camera, mặt nước hay cảm giác kéo cần còn chưa tốt.

## Giai đoạn 0: Khảo sát và khung [BỔ SUNG]

Việc: khảo sát (`05` mục 1), phỏng vấn, viết `PLAN.md`; sau khi duyệt thì tạo route, tải lười, canvas rỗng, màn tải và lỗi.

- [ ] `/games/mini-fishing` mở được trên Vercel Preview.
- [ ] Chưa đăng nhập thì về `/login`, đã đăng nhập thì vào được; asset tĩnh không bị chuyển hướng.
- [ ] Route khác không đổi, bundle của chúng không tăng.

## Giai đoạn 1: Cảnh câu góc nhìn thứ nhất (ưu tiên cao nhất)

Việc: camera; cần câu có máy (không có bàn tay), dây, phao; mặt nước; bờ, cây, núi, trời (buổi ngày); nút THẢ CÂU và KÉO CẦN; animation quăng và thu; khung 3 mức đồ họa.

Có một điểm duyệt sớm: dựng **bố cục thô** (khối đơn giản) trên màn dọc và chờ duyệt rồi mới trau chuốt.

- [ ] Toàn bộ checklist hình ảnh ở `04` mục 11.
- [ ] Máy trạng thái chạy đúng nhánh `IDLE → CASTING → WAITING → RETRIEVING → IDLE`.
- [ ] Đúng một nút khi phao ở dưới nước.
- [ ] Chủ dự án đã xem ảnh hoặc video trên điện thoại dọc và desktop và **duyệt**.

## Giai đoạn 2: Cơ chế câu

Việc: xác suất, tín hiệu cắn (phao, dây, cần, nước, tiếng cắn tạm), bấm để móc, tự kéo (cá tạm), cá thoát, tạm dừng khi ẩn tab, wake lock, tham số debug.

- [ ] Unit test cho máy trạng thái và xác suất đều qua.
- [ ] Cá cắn ngẫu nhiên; bấm kịp thì tự kéo; bấm chậm thì cá thoát.
- [ ] Nút không đổi gì khi cá cắn (kiểm tra DOM và ảnh chụp).
- [ ] Nhìn riêng cảnh 3D (tắt tiếng) vẫn nhận ra cá cắn trong 1 giây.

## Giai đoạn 3: Bộ sưu tập cá

Việc: 4 mồi và màn chọn mồi; 10 loài (dữ liệu và hình); cân nặng; cá xuất hiện trước camera; nhật kí IndexedDB theo ngày; song ngữ.

- [ ] 10 loài phân biệt được bằng mắt; chủ dự án duyệt trong `mf_gallery`.
- [ ] Unit test dữ liệu ở `03` mục 6 đều qua.
- [ ] Mỗi lần câu được ghi đúng một bản ghi, còn sau khi tải lại, đúng ngày địa phương.
- [ ] Không có bảng hay popup kết quả.

## Giai đoạn 4: Không khí và hoàn thiện

Việc: 4 buổi và chuyển cảnh; âm thanh; hiệu ứng (sương, đom đóm, phao dạ quang); Cài đặt; tối ưu; test máy thật; lối vào từ Tomato (nếu được duyệt).

- [ ] Bốn buổi khác nhau rõ rệt về cảnh, ánh sáng, âm thanh và tỉ lệ loài.
- [ ] Số đo hiệu năng theo `05` mục 5 (ghi rõ thiết bị đã đo).
- [ ] Điện thoại xoay ngang thì game tạm dừng và nhắc xoay dọc.
- [ ] Debug bị vô hiệu ở production.
- [ ] `CREDITS.md` đầy đủ.

## Nghiệm thu bản đầu tiên (theo mô tả gốc)

| # | Tiêu chí | Giai đoạn | Cách kiểm |
|---|---|---|---|
| 1 | Góc nhìn thứ nhất đúng nghĩa | 1 | Xem ảnh |
| 2 | Phong cảnh Cozy Stylized 3D | 1 | Checklist, chủ dự án duyệt |
| 3 | Cần câu có máy ở góc dưới phải, không có bàn tay | 1 | Ảnh điện thoại dọc và desktop |
| 4 | Dây và phao hoạt động | 1–2 | E2E, video |
| 5 | Mặt nước chuyển động tự nhiên | 1 | Video |
| 6 | Thả câu và thu phao | 1 | E2E |
| 7 | Cá cắn ngẫu nhiên | 2 | Unit test, debug |
| 8 | Một nút tự kéo cá | 2 | E2E |
| 9 | Không bảng kết quả, không thanh lực | 2–3 | Xem giao diện |
| 10 | Ổn định trên trình duyệt và điện thoại | 4 | Chrome/Edge/Firefox/Safari desktop, Chrome Android, Safari iOS |

## Đã chốt (30/12/2026)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Ai được chơi? | Chỉ người đã đăng nhập Tomato |
| Q7 | Điện thoại dọc hay ngang? | Dọc |
| Q8 | Model 3D lấy từ đâu? | Dựng bằng code và asset CC0 |

## Câu hỏi còn mở [CẦN CHỐT]

| # | Câu hỏi | Mặc định nếu chưa trả lời |
|---|---|---|
| Q2 | Toàn màn hình hay giữ header Tomato? | Toàn màn hình |
| Q3 | Lối vào từ đâu? | Chưa thêm vào menu |
| Q4 | Nhật kí chỉ lưu trên thiết bị hay đồng bộ theo tài khoản? | Trên thiết bị (đúng mô tả) |
| Q5 | Cá thoát thì sao? | Phao nổi lại, chờ tiếp |
| Q6 | Giữ xác suất 0,5%/giây? | Giữ, đánh giá sau khi chơi thử |
| Q9 | Phát hành production sau giai đoạn nào? | Sau giai đoạn 4 |
