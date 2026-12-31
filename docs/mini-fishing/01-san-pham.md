# 01. Đặc tả sản phẩm

## 1. Trải nghiệm mục tiêu

Người chơi ngồi câu bên một hồ nước ngọt, chọn mồi, thả câu rồi **quan sát**. Không có gì thúc ép. Bất chợt phao chìm, dây căng, cần cong. Một lần bấm đúng lúc, con cá rời mặt nước và đung đưa ngay trước mắt.

Ba nguyên tắc để cân mọi quyết định:

1. **Yên bình:** càng ít giao diện càng tốt.
2. **Quan sát:** thông tin nằm trong thế giới 3D, không nằm trên HUD.
3. **Hồi hộp:** cá có thể cắn bất cứ lúc nào, không đoán trước được.

Phong cách: **Cozy Stylized 3D, Anime Fishing**. Hình khối mềm, màu hài hòa, ánh sáng đẹp, có chiều sâu. Không low-poly quá đơn giản, không cố đạt độ chân thực của game mô phỏng.

## 2. Nền tảng

- Web trên điện thoại và desktop, là một phần của Tomato.
- Điều khiển bằng chạm hoặc chuột (phím: B10).
- **Điện thoại: màn hình dọc** (đã chốt). Bố cục được thiết kế cho màn dọc trước.
- Desktop và tablet: cùng cảnh, phủ cả cửa sổ, camera tự thích ứng.
- **[BỔ SUNG B13]** Khi điện thoại xoay ngang, hiện lớp phủ nhắc xoay dọc và tạm dừng game. Nhận biết bằng `(orientation: landscape) and (pointer: coarse) and (max-height: 500px)`.

## 3. Phạm vi bản đầu

- **PR-01** Một hồ câu hoàn chỉnh.
- **PR-02** Bốn mồi: trùn đất, cám, tép, bắp.
- **PR-03** 10 loài sinh vật nước ngọt Việt Nam (yêu cầu gốc: 8–10).
- **PR-04** Cá cắn ngẫu nhiên; bấm một nút để tự động kéo cá.
- **PR-05** Nhật kí đi câu theo ngày.
- **PR-06** Ngày và đêm theo giờ thiết bị.
- **PR-07** Âm thanh môi trường và hiệu ứng.
- **PR-08** Ba mức đồ họa: thấp, trung bình, cao.

## 4. Ngoài phạm vi

- Góc nhìn thứ ba, điều khiển đi lại, thế giới mở, multiplayer.
- Thanh máu, thanh lực, minigame kéo cá, chiến đấu với cá.
- Bảng kết quả, thông báo hướng dẫn khi cá cắn.
- Kho đồ, tiền tệ, mua mồi, nâng cấp cần, cấp độ, nhiệm vụ (mồi dùng không giới hạn).
- Bảng xếp hạng, đăng cá lên bảng tin, đồng bộ nhật kí lên server, trừ khi chủ dự án yêu cầu sau.

## 5. Luồng người chơi

1. Mở `/games/mini-fishing` (đã đăng nhập) → màn chờ tải.
2. Thấy hồ câu và tay cầm cần → chọn mồi → bấm **THẢ CÂU**.
3. Quăng cần, phao chạm nước → chỉ còn nút **KÉO CẦN**.
4. Chờ và quan sát:
   - Bấm khi chưa có cá: thu phao, quay lại bước 2.
   - Cá cắn và bấm kịp: tự động kéo cá lên, cá đung đưa trước camera rồi được thu về, ghi vào nhật kí, quay lại bước 2.
   - Cá cắn và không bấm kịp: cá thoát, phao nổi lại, tiếp tục chờ.

## 6. Giao diện theo trạng thái

| Trạng thái | Cảnh 3D | Giao diện hiển thị |
|---|---|---|
| Đang tải | Màn chờ có tiến độ | Nút quay về |
| `IDLE` | Tay cầm cần, phao treo | Chọn mồi, THẢ CÂU, Nhật kí, Cài đặt, Về Tomato |
| `CASTING` | Quăng cần | Không có |
| `WAITING` | Phao trôi theo sóng | **Chỉ KÉO CẦN** |
| `BITING` | Phao chìm, dây căng, cần cong | **Y hệt `WAITING`** |
| `HOOKED`, `SHOWING` | Kéo cá, cá trước camera | Không có |
| `RETRIEVING` | Thu dây | Không có |

- **PR-10** Nhật kí, Cài đặt và Về Tomato chỉ xuất hiện ở `IDLE`, để khung cảnh khi câu luôn sạch.
- **PR-11** Muốn rời game khi đang câu: bấm KÉO CẦN để về `IDLE`, hoặc dùng nút Back của trình duyệt (phải hoạt động bình thường).

## 7. Nhật kí đi câu

- **PR-20** Mở từ `IDLE`, dạng panel phủ một phần màn hình, không chuyển trang.
- **PR-21** Nhóm theo ngày (giờ địa phương), ngày mới nhất trên cùng, trong ngày con mới nhất trên cùng. Ngày hôm nay ghi "Hôm nay".
- **PR-22** Mỗi dòng gồm **tên loại cá** và **cân nặng**: `350 g` hoặc `1,25 kg` (tiếng Anh: `1.25 kg`).
- **PR-23** Khi trống: "Chưa có con cá nào. Thả câu thôi!".
- **PR-24** Đóng bằng nút đóng, chạm ra ngoài hoặc phím Esc.

## 8. Cài đặt

Chỉ mở ở `IDLE`, được ghi nhớ trên thiết bị:

- Đồ họa: Tự động, Thấp, Trung bình, Cao.
- Âm thanh: Bật, Tắt **[BỔ SUNG B8]**.

## 9. Ngôn ngữ [BỔ SUNG B4]

Dùng cơ chế i18n sẵn có của Tomato. Không tạo cơ chế chuyển ngôn ngữ riêng.

| Key | vi | en |
|---|---|---|
| `cast` | THẢ CÂU | CAST |
| `pull` | KÉO CẦN | REEL IN |
| `bait` | Chọn mồi | Choose bait |
| `bait.trun_dat` | Trùn đất | Earthworm |
| `bait.cam` | Cám | Bran |
| `bait.tep` | Tép | Small shrimp |
| `bait.bap` | Bắp | Corn |
| `diary` | Nhật kí đi câu | Fishing diary |
| `diary.today` | Hôm nay | Today |
| `diary.empty` | Chưa có con cá nào. Thả câu thôi! | No catches yet. Cast your line! |
| `diary.saveError` | Không lưu được nhật kí trên trình duyệt này. Cá sẽ mất khi bạn đóng trang. | This browser can't save your diary. Catches will be lost when you close the page. |
| `settings` | Cài đặt | Settings |
| `quality` | Đồ họa | Graphics |
| `quality.auto` / `low` / `medium` / `high` | Tự động / Thấp / Trung bình / Cao | Auto / Low / Medium / High |
| `sound` | Âm thanh | Sound |
| `close` | Đóng | Close |
| `back` | Về Tomato | Back to Tomato |
| `loading` | Đang chuẩn bị hồ câu… | Preparing the lake… |
| `error.webgl` | Trình duyệt chưa hiển thị được đồ họa 3D. Hãy cập nhật trình duyệt hoặc dùng thiết bị khác. | Your browser can't display 3D graphics. Update it or try another device. |
| `error.load` | Không tải được hồ câu. Kiểm tra mạng rồi thử lại. | The lake didn't load. Check your connection and try again. |
| `retry` | Thử lại | Try again |
| `rotate` | Xoay dọc điện thoại để câu | Turn your phone upright to fish |

Tên loài song ngữ nằm trong `03-du-lieu.md`.

## 10. Tích hợp với Tomato

- **PR-40** Chỉ người đã đăng nhập Tomato được chơi (đã chốt). Chưa đăng nhập thì chuyển về `/login` như các trang khác.
- **PR-41** Nếu luồng đăng nhập hiện tại hỗ trợ đường dẫn quay lại thì đưa người chơi về game sau khi đăng nhập. Không sửa luồng đăng nhập chỉ vì việc này.
- **[CẦN CHỐT]** Toàn màn hình hay giữ header/sidebar? Mặc định: toàn màn hình.
- **[CẦN CHỐT]** Lối vào từ menu nào? Mặc định: chưa thêm, truy cập bằng URL (B11).
