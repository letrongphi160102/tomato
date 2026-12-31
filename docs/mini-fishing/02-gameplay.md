# 02. Đặc tả gameplay

## 1. Máy trạng thái

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> CASTING: THẢ CÂU
  CASTING --> WAITING: phao chạm nước
  WAITING --> RETRIEVING: KÉO CẦN
  WAITING --> BITING: trúng xác suất
  BITING --> HOOKED: KÉO CẦN kịp lúc
  BITING --> WAITING: hết giờ, cá thoát
  HOOKED --> SHOWING: cá lên khỏi nước
  SHOWING --> IDLE: thu cá về
  RETRIEVING --> IDLE: thu xong
```

| Từ | Sự kiện | Sang | Việc phải làm |
|---|---|---|---|
| `IDLE` | `CAST` | `CASTING` | Mở khóa âm thanh, xin giữ màn hình sáng |
| `CASTING` | xong sau 1,5 s | `WAITING` | Phao chạm nước, gợn sóng, bắt đầu đếm tick |
| `WAITING` | `PULL` | `RETRIEVING` | Thu dây, không được cá |
| `WAITING` | tick trúng | `BITING` | Chốt loài và cân nặng; cửa sổ ngẫu nhiên đều 4–6 s |
| `BITING` | `PULL` trong cửa sổ | `HOOKED` | Móc và tự kéo |
| `BITING` | hết cửa sổ | `WAITING` | Cá thoát, hủy loài đã chốt |
| `HOOKED` | xong sau 2,5 s | `SHOWING` | **Ghi nhật kí đúng một lần** |
| `SHOWING` | xong sau 3 s | `IDLE` | Thu cá về, thả giữ màn hình |
| `RETRIEVING` | xong sau 1,2 s | `IDLE` | Thả giữ màn hình |

Sự kiện không có trong bảng thì bị bỏ qua.

## 2. Luật nút

- **GP-01** KÉO CẦN hiển thị khi và chỉ khi phao đang ở dưới nước (`WAITING`, `BITING`).
- **GP-02** Giữa `WAITING` và `BITING`, nút giống hệt nhau: cùng phần tử DOM, style, vị trí, focus. Không animation, không đổi chữ, không remount.
- **GP-03** Một lần bấm là đủ, không cần giữ. Sau khi nhận `PULL`, bỏ qua các lần bấm tiếp theo cho đến trạng thái kế.
- **GP-04** Nếu lần bấm xảy ra trước thời điểm cửa sổ kết thúc thì tính là thành công, kể cả khi cùng frame với lúc hết giờ (xử lý input trước timer).

| Tình huống | Kết quả |
|---|---|
| Chưa có cá cắn | Thu phao và dây câu |
| Cá vừa cắn | Bấm để kéo cá |
| Không kịp kéo | Cá thoát |
| Kéo được cá | Tự động kéo cá lên |
| Cá đã lên bờ | Lưu vào nhật kí đi câu |

## 3. Xác suất cắn câu

- **GP-10** Kiểm tra **mỗi 1 giây** khi ở `WAITING`, bằng bộ tích lũy thời gian, không phụ thuộc FPS.
- **GP-11** Xác suất mỗi lần: `p = 0.005 × baitRate × periodRate × locationRate`. Ba hệ số mặc định bằng `1`.
- **GP-12** Không có cơ chế bảo đảm (pity timer). Có thể chờ rất lâu, đó là chủ đích.
- **GP-13** Bộ sinh số ngẫu nhiên được truyền vào (có seed khi test).

Thời gian chờ ứng với p = 0,5%:

| Chỉ số | Giá trị |
|---|---|
| Trung bình | 200 s (3 phút 20) |
| Trung vị | 139 s |
| Sau 200 s vẫn chưa cắn | 37% số lần thả |
| Sau 5 phút vẫn chưa cắn | 22% |
| Sau 10 phút vẫn chưa cắn | 5% |

**[CẦN CHỐT]** Mặc định giữ 0,5%, chỉnh được trong config, quyết định lại sau khi chơi thử thực tế.

## 4. Khi cá cắn

- **GP-20** Trong 0,6 s đầu phải có một cú nhúng đủ rõ để nhận ra, sau đó phao chìm dần chân thực, có thể giật 1–2 lần.
- **GP-21** Dây căng, cần hơi cong, âm thanh tương ứng. Không có tín hiệu giao diện (R3).

## 5. Chọn loài và cân nặng

Thực hiện ở thời điểm cá cắn, theo công thức trong `03-du-lieu.md`. Mồi và buổi trong ngày quyết định **loài nào** dễ cắn.

## 6. Cá thoát

**[CẦN CHỐT]** Mặc định: hết cửa sổ thì cá thoát chắc chắn, phao nổi lại, dây vẫn dưới nước, tiếp tục kiểm tra từ tick kế tiếp, mồi không mất, không thông báo.

Phương án khác: mất mồi và tự thu dây.

## 7. Mồi

- **GP-30** Chỉ đổi mồi ở `IDLE`. Mặc định là trùn đất; nhớ lựa chọn lần trước.
- **GP-31** Mồi không giới hạn số lượng.

## 8. Ngày và đêm (phần logic)

| Buổi | Khoảng giờ thiết bị |
|---|---|
| `dawn` | 05:00 đến trước 07:00 |
| `day` | 07:00 đến trước 17:00 |
| `dusk` | 17:00 đến trước 19:00 |
| `night` | 19:00 đến trước 05:00 |

Đọc lại giờ ở mỗi tick. Đổi buổi giữa lúc đang chờ thì áp dụng ngay từ tick đó.

## 9. Tình huống biên

| Tình huống | Cách xử lý |
|---|---|
| Tab ẩn hoặc khóa màn hình (B1) | Dừng tick, cửa sổ cắn câu và animation; quay lại thì chạy tiếp, **không bù** thời gian |
| Điện thoại tự tắt màn hình (B2) | Screen Wake Lock khi đang câu; xin lại khi tab hiện lại; không hỗ trợ thì bỏ qua êm |
| Điện thoại xoay ngang (B13) | Hiện lớp phủ, tạm dừng như khi ẩn tab; xoay dọc lại thì chạy tiếp |
| Đổi kích thước cửa sổ trên desktop | Giữ nguyên trạng thái, cập nhật camera |
| Rời trang giữa chừng | Hủy timer, giải phóng GPU và âm thanh, thả wake lock; cá chưa kéo lên không được lưu |
| Mất WebGL context | Tạm dừng, hiện màn lỗi có nút thử lại |
| IndexedDB bị chặn hoặc đầy | Vẫn chơi được, lưu tạm trong bộ nhớ, báo một lần trong panel nhật kí |
| Đổi tài khoản trên cùng máy (B3) | Nhật kí tách theo `userKey` |
| Phiên đăng nhập hết hạn khi đang chơi | Chơi tiếp, nhật kí vẫn ghi theo tài khoản lúc vào game; lần tải lại sau yêu cầu đăng nhập |
| Đồng hồ máy bị chỉnh | Dùng giá trị mới ở tick kế |
| Bấm liên tục hoặc chạm đúp | GP-03; chặn zoom và bôi đen chữ trên vùng game |
| Lag dài một frame | Giới hạn `delta` tối đa 0,25 s cho mỗi frame |
