# **MINI FISHING**

FIRST-PERSON · COZY STYLIZED 3D · FRESHWATER FISHING

## **1. Tầm nhìn đồ họa**

Phong cách đã chọn

**Cozy Stylized 3D – Anime Fishing**

Không theo hướng low-poly quá đơn giản, cũng không cố đạt mức chân thực như game mô phỏng cao cấp. Phong cách cần có hình khối mềm mại, màu sắc hài hòa, ánh sáng đẹp và môi trường có chiều sâu.

**Bố cục giao diện :**

| Cần câu và bàn tay 
| Dây câu                 
| Phao                  
| Mặt nước              
| Bờ hồ, cây cối      
| Núi, bầu trời

Camera đứng yên ở tầm mắt người câu. Có thể rung nhẹ theo chuyển động cần câu, nhưng không di chuyển tự do.

**Những điều tuyệt đối tránh:** góc nhìn thứ ba, nhân vật đứng toàn thân, camera nhìn từ trên xuống, góc nhìn isometric hoặc camera bay quanh nhân vật.

## **2. Gameplay chính thức**

**Trước khi câu**

Người chơi chọn mồi rồi nhấn THẢ CÂU.

**Đang câu**

Chỉ có một nút KÉO CẦN. Người chơi chờ đợi và quan sát phao trong khung cảnh yên bình và thư giãn giữa thiên nhiên.

**Cá cắn câu**

Phao chìm, giật hoặc chuyển động bất thường. Không hiện chữ nhắc nhở, không thanh lực, không giao diện phụ.

**Kéo cá**

Nhấn KÉO CẦN đúng lúc, hệ thống tự động móc và kéo cá lên. Không cần giữ nút hoặc thực hiện thêm thao tác.

### **Quy tắc của nút KÉO CẦN**

| Tình huống     | Kết quả                      |
| -------------- | ---------------------------- |
| Chưa có cá cắn | Thu phao và dây câu          |
| Cá vừa cắn     | Nhấn để kéo cá               |
| Không kịp kéo  | Cá có thể thoát              |
| Kéo được cá    | Tự động kéo cá lên           |
| Cá đã lên bờ   | Lưu thông tin vào nhật kí đi câu |

Nút KÉO CẦN luôn xuất hiện khi phao đang ở dưới nước, kể cả khi cá cắn. Không thay đổi giao diện để báo hiệu cá cắn.

+ Khi cá cắn câu => phao từ từ chìm chân thực, dây căng, cần câu hơi cong, âm thanh phù hợp tương ứng.
+ Khi câu được cá lên : người chơi nhìn thấy con cá thực sự xuất hiện trước camera, đung đưa trên dây rồi được thu về. **Không có bảng kết quả bật lên.** Thông tin cá câu được lưu từng ngày trong nhật kí đi câu, gồm tên loại cá và cân nặng.

## **3. Hệ thống xác suất câu cá**

Giữ ý tưởng ngẫu nhiên:
- Kiểm tra xác suất mỗi giây, 0,5% mỗi lần => Cá có thể cắn ở bất kỳ thời điểm nào.
- Không đảm bảo rằng sau một khoảng thời gian nhất định sẽ có cá cắn.
- Mồi, địa điểm và thời điểm có thể ảnh hưởng đến xác suất.

Thời gian chờ trung bình theo xác suất cơ bản vào khoảng 3 phút 15 giây. Đây là một lựa chọn tương đối thư giãn, nhưng cần thử nghiệm thực tế để cân bằng.

Sau khi cá cắn, có một khoảng thời gian ngắn để người chơi nhận biết và nhấn nút. Thời gian ban đầu có thể thử nghiệm ở mức 4–6 giây rồi tinh chỉnh.

## **4. Danh sách sinh vật**

Chủ đề ban đầu: **các loài cá và sinh vật nước ngọt ở Việt Nam**.

Danh sách có thể mở rộng tùy ý. Mỗi sinh vật chỉ cần có dữ liệu về hình ảnh, kích thước, cân nặng, độ hiếm, môi trường xuất hiện và các loại mồi nó ưa thích.

Ban đầu chỉ cần 8–10 loài để hoàn thành bản chơi thử. Sau này bổ sung sinh vật chỉ cần thêm dữ liệu và asset tương ứng.

## **5. Ngày và đêm theo thời gian thực**

Đồng bộ giờ trên thiết bị người chơi:

| Thời gian   | Cảnh quan                 |
| ----------- | ------------------------- |
| 05:00–07:00 | Bình minh, sương nhẹ      |
| 07:00–17:00 | Ban ngày, ánh sáng trong  |
| 17:00–19:00 | Hoàng hôn, trời cam       |
| 19:00–05:00 | Ban đêm, trăng và đom đóm |

Sự thay đổi thời gian không chỉ là đổi màu bầu trời. Ánh sáng, âm thanh môi trường và tỉ lệ câu được của từng loài cá cũng thay đổi.

## **6. Công nghệ xây dựng**

Với định hướng 3D góc nhìn thứ nhất, đề xuất:

| Công nghệ         | Nhiệm vụ                                               |
| ----------------- | ------------------------------------------------------ |
| Three.js          | Dựng thế giới 3D                                       |
| React Three Fiber | Tích hợp cảnh 3D vào React nếu website đang dùng React |
| TypeScript        | Logic game                                             |
| Zustand           | Quản lý trạng thái                                     |
| GLB/GLTF          | Mô hình cần câu, cá, cây cối, vật thể                  |
| WebGL             | Hiển thị đồ họa                                        |
| IndexedDB         | Lưu bộ sưu tập và tiến trình                           |

Không cần Phaser cho hướng xây dựng 3D này.

### **Tối ưu hiệu năng**

- Sử dụng mô hình low-poly được thiết kế đẹp.
- Ánh sáng ưu tiên baked lighting và giới hạn bóng đổ thời gian thực.
- Mặt nước dùng shader nhẹ, không mô phỏng vật lý phức tạp.
- Cây cối và cỏ sử dụng instancing khi phù hợp.
- Giới hạn vật thể và hiệu ứng không cần thiết.
- Tải tài nguyên theo từng địa điểm.
- Có chế độ đồ họa thấp, trung bình và cao.

Mục tiêu kiểm thử là khoảng 30 FPS trên thiết bị di động cấu hình thấp và 60 FPS trên thiết bị đủ mạnh, không xem đó là cam kết trước khi đo thực tế.

## **7. Phạm vi phát triển**

Không để Agent làm toàn bộ game cùng một lúc. Nên chia thành bốn giai đoạn.

1. **Giai đoạn 1 — First-person Fishing Scene**

   Ưu tiên cao nhất
   - Một hồ câu hoàn chỉnh.
   - Camera thứ nhất cố định.
   - Bàn tay, cần câu, dây câu và phao.
   - Mặt nước có chuyển động và phản chiếu.
   - Phong cảnh anime 3D.
   - Nút THẢ CÂU và KÉO CẦN.
2. **Giai đoạn 2 — Fishing Mechanics**
   - Hệ thống xác suất cá cắn.
   - Phao và dây câu phản ứng.
   - Nhấn nút để móc cá.
   - Animation tự động kéo cá.
   - Cá có thể thoát nếu người chơi phản ứng chậm.
3. **Giai đoạn 3 — Fish Collection**
   - 8–10 loài sinh vật ban đầu.
   - Bốn loại mồi cơ bản: trùn đất, cám, tép, bắp.
   - Cân nặng của cá.
   - Thêm các loài mới bằng dữ liệu mở rộng.
4. **Giai đoạn 4 — Atmosphere & Polish**
   - Ngày đêm.
   - Âm thanh mặt nước, chim, ếch và côn trùng.
   - Ánh sáng và hiệu ứng môi trường.
   - Tối ưu hiệu suất trên điện thoại và desktop.
   - Hoàn thiện cảm giác thư giãn.

## **8. Những thứ không đưa vào kế hoạch**

Đây là phần cần khóa phạm vi để Agent không tự ý làm game phức tạp hơn:

- Không góc nhìn thứ ba hoặc điều khiển nhân vật đi lại.
- Không thế giới mở.
- Không multiplayer.
- Không thanh máu, thanh lực hay minigame kéo cá.
- Không bảng kết quả sau mỗi lần câu.
- Không thông báo hướng dẫn khi cá cắn.
- Không hệ thống chiến đấu với cá.

## **9. Tiêu chuẩn nghiệm thu bản đầu tiên**

Màn hình có góc nhìn thứ nhất đúng nghĩa

Phong cảnh hồ câu phong cách Cozy Stylized 3D

Bàn tay và cần câu xuất hiện ở góc dưới bên phải

Dây câu và phao hoạt động

Mặt nước có chuyển động tự nhiên

Thả câu và thu phao hoạt động

Cá có thể cắn câu ngẫu nhiên

Nhấn một nút để tự động kéo cá

Không có bảng kết quả hay thanh lực

Chạy ổn định và tương thích trên trình duyệt và điện thoại

**Quyết định quan trọng** hãy làm thật tốt một hồ câu trước. Đừng để Agent vội vàng tạo ra nhiều bản đồ, nhiều loài cá hoặc nhiều tính năng trong khi camera, mặt nước và cảm giác kéo cần vẫn chưa tốt.

MINI FISHING nên khiến người chơi có cảm giác đang ngồi trước một hồ nước yên bình, nhìn phao trôi theo sóng và hồi hộp khi nó bất ngờ chìm xuống.

Đó mới là linh hồn của trò chơi.