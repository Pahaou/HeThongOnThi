# Mô phỏng sai số của bài kiểm tra thích ứng

Đo độ chính xác của **điểm dự đoán trên ngân hàng câu hỏi của khóa** bằng học viên ảo, trước khi có dữ liệu thật. Thiết kế thuật toán và kịch bản: [docs/specs/kiem-tra-thich-ung.md](../specs/kiem-tra-thich-ung.md). Điểm này là điểm kỳ vọng khi làm toàn bộ ngân hàng câu của khóa, không phải điểm thi THPT.

- Lệnh: `cd backend && npm run irt:simulate -- --seed 1 --students 1000`
- Số liệu gốc: [2026-12-18-mo-phong.json](2026-12-18-mo-phong.json) (seed 1, 1.000 học viên ảo mỗi kịch bản, chạy 31,7 giây)
- Bảng dưới do script in ra, chép nguyên văn. Các số được làm tròn 3 chữ số trong script, giống hệt file JSON.

## Cách mô phỏng (tóm tắt)
- **Ngân hàng câu:** lấy từ `backend/prisma/dataset/*.json`, gồm nhãn độ khó, chủ đề và số phương án thật.
- **Học viên ảo:** năng lực θ ~ N(0, 1), cộng độ lệch theo từng chủ đề ~ N(0; 0,5).
- **Ba kịch bản:**
  1. *Đúng mô hình:* độ khó thật trùng nhãn.
  2. *Thực tế, chưa hiệu chỉnh:* độ khó thật = nhãn + N(0; 0,7), độ phân biệt U(0,6; 1,8), đoán mò 1/số phương án. Mô hình vẫn dùng nhãn.
  3. *Thực tế, đã hiệu chỉnh:* như kịch bản 2. Trước đó cho mỗi câu đúng 30 lượt làm đầu tiên giả lập, mỗi người làm khoảng 40 câu, rồi chạy `calibrate`.
- **"Điểm thật"** là 10 × xác suất đúng trung bình trên toàn ngân hàng, tính theo tham số thật. **Sai số** = điểm dự đoán − điểm thật (thang 10).
- **"Trúng chủ đề yếu"** là tỉ lệ chủ đề mất nhiều điểm nhất (theo tham số thật) nằm trong 3 chủ đề được báo.
- **Mốc so sánh cho chủ đề yếu:** luôn báo 3 chủ đề nhiều câu nhất, không cần làm bài.

## Kết quả

### Hóa học (ôn thi THPT) (1890 câu, 8 chủ đề)

| Kịch bản | MAE | RMSE | Độ lệch | Phủ 95% | Độ rộng khoảng | Số câu TB | Trúng chủ đề yếu | Trúng nếu chỉ chọn 3 chủ đề lớn nhất | MAE 20 câu ngẫu nhiên | RMSE 20 câu ngẫu nhiên |
|---|---|---|---|---|---|---|---|---|---|---|
| Đúng mô hình | 0.698 | 0.879 | 0.018 | 0.937 | 3.249 | 18.177 | 0.943 | 0.981 | 0.824 | 1.041 |
| Thực tế, chưa hiệu chỉnh | 0.717 | 0.906 | 0.115 | 0.921 | 2.972 | 18.412 | 0.845 | 0.982 | 0.797 | 0.998 |
| Thực tế, đã hiệu chỉnh | 0.706 | 0.893 | -0.088 | 0.92 | 3.047 | 17.778 | 0.903 | 0.986 | 0.808 | 1.013 |

### Hệ thống máy tính, mạng và bảo mật (172 câu, 6 chủ đề)

| Kịch bản | MAE | RMSE | Độ lệch | Phủ 95% | Độ rộng khoảng | Số câu TB | Trúng chủ đề yếu | Trúng nếu chỉ chọn 3 chủ đề lớn nhất | MAE 20 câu ngẫu nhiên | RMSE 20 câu ngẫu nhiên |
|---|---|---|---|---|---|---|---|---|---|---|
| Đúng mô hình | 0.696 | 0.885 | 0.001 | 0.939 | 3.332 | 18.156 | 0.98 | 0.991 | 0.808 | 0.999 |
| Thực tế, chưa hiệu chỉnh | 0.642 | 0.813 | 0.017 | 0.944 | 3.018 | 18.324 | 0.97 | 0.996 | 0.819 | 1.034 |
| Thực tế, đã hiệu chỉnh | 0.698 | 0.893 | -0.117 | 0.909 | 2.947 | 18.059 | 0.953 | 0.997 | 0.761 | 0.971 |

## Đối chiếu tiêu chí trong spec
- **Đạt:** ở kịch bản "Đúng mô hình", MAE của bài thích ứng nhỏ hơn cách 20 câu ngẫu nhiên ở cả hai khóa: 0.698 so với 0.824, và 0.696 so với 0.808. Số câu dùng ít hơn: trung bình 18.177 và 18.156.
- **Đạt:** tỉ lệ khoảng 95% chứa điểm thật là 0.937 và 0.939, nằm trong khoảng 90–98%.

## Nhận xét
- **Dữ liệu "bẩn":** ở cả 4 dòng thuộc kịch bản 2 và 3, bài thích ứng vẫn có MAE nhỏ hơn cách 20 câu ngẫu nhiên: 0.717 so với 0.797, 0.706 so với 0.808, 0.642 so với 0.819, và 0.698 so với 0.761. Độ phủ khoảng vẫn từ 0.909 trở lên.
- **Hiệu chỉnh với 30 lượt mỗi câu chưa cải thiện rõ** trong mô phỏng này. Ở Hóa, MAE giảm từ 0.717 xuống 0.706. Ở Mạng, MAE tăng từ 0.642 lên 0.698, và độ lệch chuyển sang âm. Đây là giả thuyết, chưa kiểm chứng: dữ liệu giả lập có đoán mò và độ phân biệt khác nhau, mà 1PL không mô tả được hai yếu tố này. Hiệu chỉnh vì thế dồn chúng vào b, và 30 lượt vẫn còn nhiễu. Cần đo lại trên dữ liệu thật trước khi kết luận.
- **Chủ đề yếu chưa có giá trị thêm.** Ở mọi dòng, tỉ lệ trúng của bài thích ứng (0.845–0.98) thấp hơn mốc "chỉ chọn 3 chủ đề lớn nhất" (0.981–0.997).
  - Lý do: "điểm mất" của một chủ đề tỉ lệ với số câu của chủ đề đó, nên chủ đề lớn gần như luôn đứng đầu. Trong khi đó, khoảng 18 câu chia cho 6–8 chủ đề chỉ cho 2–3 câu mỗi chủ đề, quá ít để đảo thứ tự đúng.
  - Mô phỏng chỉ dùng câu trong bài kiểm tra. Bản chạy thật còn cộng 20 câu gần nhất mỗi chủ đề từ các lần ôn khác (theo spec), nên có thể khá hơn, nhưng chưa đo.
- **Luật dừng:** ngưỡng SE ≤ 0,45 (spec đã sửa từ 0,35, xem lý do trong spec) cho trung bình 17.778–18.412 câu.
