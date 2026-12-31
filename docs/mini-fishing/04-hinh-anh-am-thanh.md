# 04. Đặc tả hình ảnh và âm thanh

## 1. Định hướng

Cozy Stylized 3D, Anime Fishing: khối mềm, chuyển sắc mượt, bóng đổ có màu, không viền đen gắt, không vật liệu PBR tả thực. Bối cảnh: hồ quê Việt Nam với lũy tre, lau sậy, hoa súng, núi xa **[BỔ SUNG B6]**.

Phao là vật **rực màu nhất** trên màn hình; mọi thứ khác dịu hơn để mắt luôn tìm về phao.

## 2. Bố cục và camera

Sáu lớp chiều sâu, từ gần đến xa: cần câu có máy → dây → phao → mặt nước → bờ và cây → núi và trời.

Khởi điểm:

- Mắt người ngồi cao 1,2 m trên mặt nước, camera chúc xuống khoảng 8°.
- FOV dọc: 65–70° trên điện thoại (màn dọc), 50–55° trên desktop.
- Phao cách camera 3,5–4,5 m.

Mục tiêu đo được trên màn hình (điện thoại dọc và desktop):

- **AV-01** Đường chân trời cách mép trên 33–42%.
- **AV-02** Phao cách mép trên 58–68%, gần giữa theo chiều ngang.
- **AV-03** Cần câu có máy ở **góc dưới bên phải**, không có bàn tay; ngọn cần vươn về phía giữa.
- **AV-04** Nút không che phao, dây hay máy câu; chừa safe-area.
- **AV-05** Cần câu và máy câu được đặt theo **không gian camera và tỉ lệ màn hình**, không hardcode tọa độ thế giới (màn dọc rất hẹp theo chiều ngang).

Bố cục chuẩn trên điện thoại dọc (390×844):

```text
┌────────────────────────────┐   0%
│  trời, mây                 │
│       ▲      núi xa   ▲▲   │
│  ▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲▲  │
│~~~~~~~~~~ chân trời ~~~~~~~│  38%
│ tre, lau       ╲ ngọn cần  │  41%
│                ┊╲          │
│               ┊  ╲         │  dây
│              ┊    ╲        │
│             ●      ╲       │  62%  phao
│ ≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈≈╲≈≈≈≈≈ │  mặt nước
│ hoa súng             ╲◎◎   │  74%  máy câu cổ điển
│                       ╲▓▓▓ │       cán cần ra mép dưới phải
│       [  KÉO CẦN  ]        │  92%
└────────────────────────────┘ 100%
```

Cán cần đi ra **góc dưới phải**, không đi xuống đáy giữa, để chừa dải dưới cùng cho nút. Khung ngang rất hẹp (khoảng 35°): dùng tre, lau, hoa súng đóng khung hai mép, không dàn cảnh theo chiều rộng. Desktop giữ cùng thứ tự lớp: cần câu có máy ở góc dưới phải (không có bàn tay), phao gần giữa, nút ở đáy giữa.

Camera không di chuyển tự do. Chỉ rung rất nhẹ (≤ 0,3°) theo chuyển động cần; tắt khi người dùng bật `prefers-reduced-motion`.

## 3. Màu và ánh sáng theo buổi

Giai đoạn 1–3 làm buổi **ngày**, nhưng mọi màu phải đọc từ `config/palettes.ts` ngay từ đầu.

| Thuộc tính | dawn | day | dusk | night |
|---|---|---|---|---|
| Trời đỉnh | `#9CB8E0` | `#58A8E8` | `#4E5A97` | `#0A1330` |
| Trời chân | `#FFD7B5` | `#D6F0FF` | `#FF9A62` | `#243561` |
| Nắng / trăng | `#FFC59A` 0.9 | `#FFF3D6` 1.4 | `#FF8145` 1.0 | `#AFC4FF` 0.45 |
| Hemisphere trời / đất | `#CFE0FF` `#7A8B6A` | `#DCEEFF` `#8A9A5B` | `#FFB58A` `#4E4A5E` | `#3B4F86` `#111A24` |
| Sương (fog) | `#E9E2E6`, dày | `#CFE6F2`, mỏng | `#E7A58C`, vừa | `#18244A`, vừa |
| Nước nông / sâu | `#8FB3B8` `#3F6672` | `#5CC1B6` `#1E6A86` | `#D98A63` `#3B3F6E` | `#1B2F55` `#0A1230` |
| Điểm nhấn | Sương là là mặt nước | Mây nhỏ, lấp lánh nắng | Viền sáng ấm, nắng thấp | Trăng, vệt trăng, sao, đom đóm `#E6FF8F` |

- **AV-10** Ban đêm vẫn phải thấy rõ phao, cần và bờ. Đầu phao phát sáng (phao dạ quang) **[BỔ SUNG B5]**.
- **AV-11** Chuyển màu nội suy trong 10 phút đầu của buổi mới **[BỔ SUNG B7]**. Logic tỉ lệ cá vẫn đổi đúng mốc giờ.
- **AV-12** R3F mặc định dùng tone mapping ACES, làm bạc màu kiểu anime. Đặt tường minh `NeutralToneMapping` hoặc `flat`, rồi so lại với bảng màu.

## 4. Cách dựng cảnh

- **Vật liệu:** toon mềm (`MeshToonMaterial` với gradient 3–4 bậc, hoặc shader riêng), có thể thêm rim light nhẹ.
- **Trời:** dome gradient, đĩa mặt trời/trăng, vài đám mây mềm.
- **Núi:** 2–3 lớp bóng núi, càng xa càng nhạt (phối cảnh khí quyển).
- **Bờ:** đường bờ cong tự nhiên, không thẳng hàng; tre, lau, cỏ dùng `InstancedMesh`, lay động bằng vertex shader.
- **Tiền cảnh:** hoa súng, vài ngọn lau ở hai mép để tạo chiều sâu, không che phao.

## 5. Mặt nước

- **AV-20** Shader nhẹ: màu theo góc nhìn (fresnel), 2 lớp nhiễu trôi ngược nhau, đốm nắng/trăng.
- **AV-21** Gợn sóng tròn tại phao khi chạm nước, nhúng, giật và kéo lên.
- **AV-22** Phản chiếu theo mức đồ họa: **Cao** dùng planar reflection nửa độ phân giải; **Trung bình** dùng ảnh bóng trời và bờ dựng sẵn, có méo theo sóng; **Thấp** chỉ gradient và nhiễu.
- Không mô phỏng vật lý chất lỏng.

## 6. Phao, dây, cần câu có máy

- **Phao:** phao thân dài kiểu Việt Nam, đầu cam đỏ `#FF5A36` to rõ và bắt mắt nhất khung hình; bập bềnh đúng theo sóng.
- **Dây:** đường cong Bezier từ ống cước máy câu luồn qua 5 khoen tới ngọn cần rồi xuống phao; chùng khi nghỉ, thẳng khi căng. Dùng `Line` của drei (line WebGL thường chỉ dày 1px); cập nhật điểm mà không cấp phát mỗi frame.
- **Cần câu có máy (không có bàn tay) [BỔ SUNG B6]:** cần câu tre/gỗ với máy câu tròn cổ điển đặt ở góc dưới phải, 5 khoen dẫn dây kim loại, đầu cần ruby; uốn theo một tham số `bend` 0..1, càng gần ngọn cong càng nhiều; tay quay và ống cước xoay mượt khi thu dây và kéo cá.

## 7. Bảng chuyển động

| Cảnh | Thời lượng | Mô tả |
|---|---|---|
| Nghỉ | lặp | Phao treo đung đưa nhẹ, cần dao động rất khẽ |
| Quăng | 1,5 s | Vung sau, vung trước, phao bay vòng cung, tõm, gợn sóng |
| Chờ | lặp | Phao bập bềnh, trôi ±5 cm, thỉnh thoảng có gợn |
| Cắn | 4–6 s | Nhúng rõ trong 0,6 s đầu, chìm dần, giật 1–2 lần, dây căng, cần cong 0.15–0.25 |
| Thoát | 0,5 s | Phao bật nổi, nảy nhẹ, dây chùng lại |
| Thu không có cá | 1,2 s | Nhấc cần, máy câu quay thu dây, phao rời nước về dưới ngọn cần |
| Kéo cá | 4,5 s | Cần cong mạnh, máy câu quay nhanh, giằng co dưới nước rồi phá nước; cá nặng làm cần cong hơn **[BỔ SUNG B12]** |
| Khoe cá | 3 s | Cá treo gần chính giữa trước camera (con lắc tắt dần), quẫy, giọt nước rỏ, rồi được thu xuống |

Dùng easing hoặc spring, không chuyển động tuyến tính.

**AV-30** Cá khi khoe: treo trên dây, đầu hướng lên, quay nghiêng cho thấy rõ hình dáng; chiều dài thân trên màn hình = `clamp(L/60, 0.2, 0.5)` × chiều cao màn hình. Không kèm chữ hay bảng.

## 8. Giao diện

- Nút dạng viên, cao ≥ 56 px, rộng ≥ 200 px, có trạng thái nhấn.
- Màu: tre `#D9B26F` (nền nút), xanh hồ sâu `#16394A` (chữ), panel `rgba(14,36,48,.84)` với chữ `#F3F7F4`. Không dùng màu cam của phao cho nút.
- Font: Baloo 2 cho nút, Be Vietnam Pro cho nội dung (đủ dấu tiếng Việt), tự host. Nếu font của Tomato hợp và đủ dấu thì dùng lại.

## 9. Âm thanh

| id | Khi nào | Lặp |
|---|---|---|
| `amb_water` | Luôn | Có |
| `amb_dawn` / `amb_day` | Chim, gió nhẹ | Có |
| `amb_dusk` | Ếch, chim thưa dần | Có |
| `amb_night` | Côn trùng, ếch | Có |
| `ui_tap`, `cast`, `float_plop` | Thao tác, quăng, phao chạm nước | Không |
| `bite` | Phao nhúng (nghe rõ nhưng không giống chuông báo) | Không |
| `line_tension`, `retrieve`, `fish_out`, `fish_flap` | Căng dây, thu, cá lên, cá quẫy | Không |

Chuyển âm nền bằng crossfade 3 s. Định dạng MP3 hoặc AAC, tổng ≤ 1,5 MB. Mở khóa audio ở lần chạm đầu tiên; dừng khi tab ẩn.

## 10. Asset và giấy phép

Đã chốt: dựng bằng code, bổ sung **chỉ asset CC0**.

1. Dựng bằng code và shader: nước, trời, núi, cây, cần câu có máy, phao, cá theo preset.
2. Asset CC0 khi code không đạt chất lượng, hoặc cho âm thanh (ví dụ Kenney, Quaternius, Poly Haven; lọc CC0 trên Freesound). Kiểm tra giấy phép **từng file**, tải về repo, không hotlink.

- **AV-40** Ghi mọi asset ngoài vào `public/games/mini-fishing/CREDITS.md` (file, nguồn, tác giả, giấy phép).
- **AV-41** Không dùng asset ngoài CC0, không rõ giấy phép hoặc lấy từ game khác.
- **AV-42** GLB nén bằng meshopt, texture ≤ 1024 px (WebP hoặc KTX2). Decoder tự host (drei mặc định tải Draco từ CDN gstatic, có thể bị CSP chặn).
- **AV-43** Nếu không lấy được asset đạt chất lượng, dùng placeholder **ghi rõ là tạm** và báo cho chủ dự án.
- **AV-44** Mỗi mô hình dựng bằng code được xem riêng trong thư viện mô hình (`mf_gallery=1`) trước khi ghép vào cảnh.

## 11. Checklist chất lượng hình ảnh (cổng duyệt giai đoạn 1)

- [ ] Đạt AV-01 đến AV-05 ở 390×844, 360×800 và 1440×900.
- [ ] Phân biệt rõ 6 lớp chiều sâu.
- [ ] Nước chuyển động tự nhiên, có phản chiếu, không lộ hoa văn lặp.
- [ ] Phao đọc được ngay trong 1 giây đầu nhìn vào.
- [ ] Không còn vẻ "three.js mặc định": vật liệu xám, trời phẳng, răng cưa, mép hồ lộ cạnh.
- [ ] Đặt cạnh mô tả "Cozy Stylized Anime", một người lạ đồng ý là khớp.
