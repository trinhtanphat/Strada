# Strada: đối chiếu site gốc với bản QS3D

- Gốc: https://strada-passo-sera.lexn8.chatgpt.site/
- Bản solo QS3D: https://strada.qs3d.site/
- Fork giữ nguyên toàn bộ lịch sử main tại `49c6e860c5370dbeac152e8b1a59f57cb88c219a`: 4 commit, 1 nhánh upstream, 0 tag. `qs3d/hosting` là nhánh bổ sung.

## Phần trùng và phần khác

- Bản Vite được dựng trên WIN11-181 từ 397 tệp build/test/runtime đã xác minh Git blob. Kiểm thêm 67/67 tài sản chạy của thư mục public khớp bản build. Hai bản dựng độc lập cho cùng JS/CSS, 400/400 test của upstream đạt mỗi bản.
- JS `index-CobbB2bV.js` và CSS `index-K8qx86WQ.css` khớp từng byte giữa gốc và bản dùng cho QS3D. Đã xác minh các tập tin mô hình đã giải gói và mẫu gallery, địa hình, âm thanh với blob của upstream. HTML thì khác: site gốc gộp hình học không mất dữ liệu, QS3D phục vụ dist mặc định. Không đồng nhất hai HTML hoặc gán bản backend gốc cho QS3D.
- Chrome WebGL2 chức năng trên 181: site gốc và bản build loopback cho kết quả lái W và đổi camera C khớp tại hai checkpoint; không có lỗi JS hoặc tải asset trong lượt đạt. Đây không phải phép đo FPS phần cứng. Build QS3D cũng mở Pause bằng cảm ứng Chromium.
- HTTPS QS3D đã qua đối chiếu SHA index, JS/CSS, ảnh mẫu và LICENSE với bản phát hành. Private drive, pass mời và dữ liệu người chơi của site gốc không được sao chép; QS3D chỉ mở solo. Giấy phép được phục vụ ở `/licenses/`.
