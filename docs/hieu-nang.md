# Hiệu năng và kịch bản sự cố (giai đoạn 5)

Đo ngày 16/11/2026 trên máy phát triển (Windows 11, Docker Desktop); Postgres 16, Redis 7 và backend chạy trong Docker. Công cụ: k6 0.55 ([backend/loadtest/exam.js](../backend/loadtest/exam.js)); đối chiếu dữ liệu: [backend/loadtest/verify.ts](../backend/loadtest/verify.ts). Cách chạy lại: [backend/loadtest/README.md](../backend/loadtest/README.md).

## Kịch bản tải
300 thí sinh cùng lúc vào một kỳ thi 6 câu: vào thi (sinh và đóng băng đề), lưu từng câu cách nhau 1-3 giây, rồi nộp gần như đồng thời. Đăng nhập không nằm trong phép đo (token ký sẵn).

## Trước và sau tối ưu

| Chỉ số | Trước | Sau |
|---|---|---|
| Thí sinh vào thi được | 269/300 (10,3% lỗi) | **300/300** |
| Request lỗi | 1,42% | **0%** |
| Lưu câu trả lời, p95 | 258 ms | **31 ms** |
| Nộp bài, p95 | 678 ms | **64 ms** |
| Vào thi, p95 | 2,45 s | 2,40 s |
| Câu đã lưu còn trong DB | không đối chiếu | **1800/1800** |
| Bài được chấm | không đối chiếu | **300/300**, xong ~0,1 s sau khi nộp |

"Trước" là backend chạy trực tiếp trên Windows, k6 trong Docker gọi ra; "sau" là backend trong cùng mạng Docker, cộng các điều chỉnh dưới đây. Hai lần đo khác cả môi trường lẫn mã, nên bảng không tách riêng tác dụng của từng điều chỉnh.

**Điều chỉnh:**
1. Chạy backend trong mạng Docker như khi triển khai. 31 lỗi ban đầu đều là `connection refused` ở lớp chuyển cổng của Docker Desktop khi mở 300 kết nối cùng lúc; tăng backlog và pool trên Windows vẫn còn 14 lỗi loại này.
2. Hàng đợi kết nối TCP 4096 (mặc định Node 511).
3. Pool kết nối Postgres 20 (mặc định của `pg` là 10), chỉnh bằng `DB_POOL_SIZE`. Riêng thay đổi này không làm giảm p95 vào thi.
4. Màn giám thị chỉ truy vấn khi có giám thị đang xem (trước đó mỗi lần vào thi/lưu bài tốn thêm 2 truy vấn).
5. Rate limit theo người dùng ([ADR-004](decisions/ADR-004-rate-limit-theo-nguoi-dung.md)).

**Còn lại:** vào thi là bước chậm nhất (p95 2,4 s khi 300 người vào cùng một thời điểm). Hướng cải thiện nếu cần: sinh sẵn đề khi công bố kỳ thi, hoặc cache kho câu hỏi theo kỳ thi.

## Kịch bản sự cố đã kiểm chứng

| Kịch bản | Cách kiểm chứng | Kết quả |
|---|---|---|
| Tắt server giữa kỳ thi | k6 300 thí sinh; `docker kill` backend ở giây thứ 7, bật lại; đối chiếu DB | Server trả lời lại sau 7 s. **1288/1288** câu server đã xác nhận còn đủ, **299/299** bài đã nộp đều được chấm. Request trong lúc tắt thất bại (k6 không gửi lại; client thật giữ trong IndexedDB rồi gửi bù) |
| Server tắt sau khi nhận nộp, trước khi chấm | e2e | Lượt quét 30 s xếp hàng lại và chấm đủ ([ADR-003](decisions/ADR-003-hang-doi-cham-diem.md)) |
| Rút mạng giữa giờ thi | Trình duyệt thật (Edge headless): offline chọn 2 câu, có mạng lại thì F5 ngay | Hiện "2 câu chờ gửi"; sau F5 trang và server đều có đủ 2 câu ([ADR-002](decisions/ADR-002-dong-bo-offline.md)) |
| Mất mạng sát giờ nộp | e2e: gửi bù 30 s sau hạn | Nhận câu chọn trước hạn, bỏ câu chọn sau hạn |
| Mở bài ở hai thiết bị | Trình duyệt thật + e2e | Tab cũ bị khóa ghi, ghi sự kiện đổi máy cho giám thị |
| Nộp lặp / đồng thời | e2e | Chấm đúng một lần |
| Giảng viên sửa đáp án giữa giờ thi | e2e | Vẫn chấm theo đề đã đóng băng ([ADR-001](decisions/ADR-001-dong-bang-de-thi.md)) |
| Gia hạn đồng thời | e2e | Cộng đủ cả hai lần |

## Kiểm thử tự động
- Unit test 111 (backend, 08/12/2026): chấm điểm, tính giờ, sinh đề theo ma trận, đọc Excel, mức năng lực, chọn câu theo điểm yếu, đầu ra AI, tìm kiếm bỏ dấu.
- e2e 126 (08/12/2026, 17 bộ) trên Postgres và Redis thật, chạy trong CI ở mỗi PR.

## AI chạy trên máy (Ollama)
_Từ [ADR-007](decisions/ADR-007-chuyen-sang-gemini.md), các tính năng AI khác đã chuyển sang Gemini (số đo ở mục [AI trên Gemini](#ai-trên-gemini-api)), còn khung chat vẫn chạy bằng Ollama khi `CHAT_PROVIDER=ollama` (cập nhật 05/12/2026). Số đo dưới đây vẫn áp dụng cho khung chat trong trường hợp đó; với các tính năng khác chỉ giữ làm lịch sử._

Đo ngày 27/11/2026 trên cụm production ở máy cá nhân: Intel i5-12500H, RAM 16 GB, RTX 3050 Laptop 4 GB VRAM, Ollama 0.40.18, model `qwen2.5:3b` (1,9 GB, chạy hết trên GPU). Gọi qua API thật của app bằng tài khoản demo.

| Tính năng | Thời gian | Token trung bình (vào / ra) | Chất lượng |
|---|---|---|---|
| Sinh 10 câu từ đoạn tài liệu HTTP (~1.500 ký tự) | 21–27 giây | 444 / 953 | 3 lần chạy: 3, 6, 5 câu dùng được ngay trên 10. Lỗi thường gặp: câu trùng, đánh dấu sai đáp án mã trạng thái, câu phủ định |
| Sinh 3 câu từ một bài học có sẵn | 6–7 giây | | 3/3 dùng được ở lần 2; lần 3 cả 3 câu bị app loại vì sai định dạng (app chỉ lưu câu hợp lệ) |
| Giải thích đáp án | 1,8–3,5 giây | 195 / 177 | 2/3 câu tốt. Câu nhiều đáp án đúng (flex/grid/block) có lúc chỉ nêu 2 trong 3 |
| Gợi ý ôn | 1,5 giây | 96 / 113 | Đúng giọng, nhưng khi chưa có chủ đề yếu thì đưa lời khuyên chung chung (có lần nhắc JavaScript, không có trong khóa) |

- Lần gọi đầu sau khi bật máy mất thêm khoảng 40 giây để nạp model; sau đó model được giữ trong bộ nhớ 30 phút. **Trước buổi demo nên gọi thử một lần.**
- Đổi prompt (cấm câu phủ định và phương án chồng ý; nêu đủ mọi đáp án đúng) và giới hạn số token đầu ra nâng tỉ lệ câu dùng được từ 3/10 lên 5–6/10, và hết trường hợp giải thích chạy quá 30 giây.
- `qwen3:4b` bị loại: không vừa VRAM (16 token/giây), sinh 10 câu quá 120 giây nên rơi về dự phòng.
- Đặt model không tồn tại: sinh câu hỏi trả 503 có hướng dẫn soạn tay, giải thích và gợi ý dùng dự phòng, không có lỗi 500.
- **Đo lại sau khi nâng cấp sinh câu hỏi (T20, 02/12/2026)**, cùng máy và model, 3 lần × 10 câu, độ khó trung bình, mỗi lần một khóa mới (không có câu mẫu, không có câu để loại trùng). Đoạn tài liệu HTTP gốc của lần đo 27/11 không được lưu nên đã viết lại một đoạn cùng phạm vi (1.559 ký tự) và lưu tại `backend/scripts/fixtures/http.md`; kết quả từng câu ở `docs/do-ai/2026-12-02-sinh-cau-http-ollama.json`. Vì tài liệu khác, so sánh với 3/6/5 chỉ mang tính tương đối.
  - Thời gian 27,6–31,5 giây (cũ 21–27). Token vào 784, ra 1.992–2.257 mỗi lần (cũ 444 / 953): prompt dài hơn vì thêm luật loại câu, và mỗi câu kèm đoạn căn cứ.
  - Câu dùng được ngay, không phải sửa (Claude Code chấm theo tiêu chí: đúng theo tài liệu, một đáp án đúng rõ ràng, phương án nhiễu hợp lý, không sai thuật ngữ): **1, 7, 5 trên 10**. Lần 3 app loại 1 câu sai định dạng. Không cải thiện rõ so với 3/6/5.
  - Lỗi thường gặp: gán tính chất sai cho HTTP/2 ("dùng nhiều kết nối TCP"), coi HTTP chạy "cổng 80 và 443", sai tên mã ("201 OK"), nhiều câu cùng ý về HTTP/2 trong một lượt (loại trùng chỉ bắt câu trùng chữ, không bắt trùng ý).
  - Dù prompt cho phép trộn ba loại, cả 29 câu đều là "một đáp án": `qwen2.5:3b` không theo yêu cầu trộn loại.
  - Đoạn căn cứ có ở mọi câu và phần lớn chép đúng nguyên văn tài liệu, nên giảng viên đối chiếu nhanh được. Đây là điểm cải thiện chính của T20 với model nhỏ.
- **AI rà soát câu hỏi (T21, 02/12/2026)**, cùng máy và model. Bộ 10 câu cố tình sai, mỗi loại lỗi 2 câu (`backend/scripts/fixtures/review-10.json`), cộng nhóm đối chứng 5 câu đúng (`review-good-5.json`); mỗi bộ chạy 3 lần, mỗi lần một khóa mới. Kết quả từng câu ở `docs/do-ai/2026-12-02-ra-soat-ollama.json`.
  - Thời gian 5,7–6,5 giây cho lô 10 câu, 2,1–3,0 giây cho lô 5 câu. Token lô 10 câu: vào 774, ra 421–436.
  - Câu sai được gắn cờ: 10/10 cả 3 lần; nhưng **đúng loại lỗi chỉ 3, 3, 4 trên 10**. Bắt đúng ổn định: phủ định kép rõ ("không phải là không đúng"), câu hỏi thiếu chủ ngữ ("Giao thức này tốt hơn không?"), đáp án cổng 80/443 bị đánh dấu ngược. Hai câu trùng ý (HTTPS cổng 443) chưa lần nào được gắn DUPLICATE.
  - Nhóm đối chứng: **cảnh báo nhầm 2, 2, 5 trên 5 câu đúng**. Nhiều ghi chú vô nghĩa ("Đáp án đúng là A, nhưng A được đánh dấu là A").
  - Kết luận: trên `qwen2.5:3b` tính năng rà soát gần như gắn cờ mọi câu, chưa giúp lọc câu. Giao diện ghi rõ điều này khi chạy AI trên máy. Cần đo lại với Claude (`claude-sonnet-5-5`) khi có API key.
- **Đo mọi tính năng AI (T31, 02/12/2026)**, cùng máy và model, gọi qua API thật bằng tài khoản demo trên khóa "Nhập môn lập trình Web" của seed, mỗi tính năng **1 lần** sau một lượt chat để nạp model (lần nạp mất 4,4 giây). Token lấy từ bảng `ai_usages`; kết quả thô ở `docs/do-ai/2026-12-02-tat-ca-tinh-nang-ollama.json`.

| Tính năng | Vai trò | Thời gian | Token vào / ra | Ghi chú chất lượng |
|---|---|---|---|---|
| Sinh 5 câu bù ô thiếu (tài liệu = nội dung bài học của khóa) | Giảng viên | 15,4 giây | 691 / 1.145 | 4 câu vào DRAFT, 1 câu bị loại vì trùng ngân hàng |
| Rà soát 4 câu vừa sinh | Giảng viên | 2,6 giây | 640 / 175 | Gắn cờ cả 4 câu (giống kết quả T21: model nhỏ gắn cờ gần như mọi câu) |
| Viết giải thích còn thiếu | Giảng viên | 5,3 giây | 448 / 389 | Đề xuất cho 6 câu, không bản nào bị loại |
| Đề xuất ma trận đề (10 câu, 15 phút) | Giảng viên | 3,8 giây | 316 / 264 | Qua kiểm tra của server, tổng đúng 10 câu |
| Giải thích đáp án | Học viên | 2,6 giây | 222 / 192 | |
| Lời khuyên theo điểm yếu | Học viên | 2,0 giây | 96 / 150 | |
| Bộ câu cá nhân 5 câu từ bài học | Học viên | 13,5 giây | 407 / 1.011 | 5/5 câu qua kiểm tra cấu trúc |
| Chat một lượt kèm ngữ cảnh bài học | Học viên | 1,0 giây | 282 / 72 | Tóm tắt đúng ý bài |
| Đề thi thử từ yêu cầu "5 câu, 10 phút, dễ" | Học viên | 1,4 giây | 261 / 94 | Đúng 10 phút và mức dễ nhưng ra **6 câu** thay vì 5; tên đề vô nghĩa ("Đề Thi Thể Hiến") |
| Nhận xét + kế hoạch 7 ngày | Học viên | 3,7 giây | 304 / 262 | 7/7 mục trỏ đúng bài học/đề có thật, nhưng nội dung mục chỉ lặp tên bài; nhận xét tự mâu thuẫn ("CSS là điểm yếu duy nhất" khi cả 3 chủ đề đều 0 điểm) |

  Đây là số đo một lần, chỉ để biết cỡ thời gian và token; thời gian thay đổi theo độ dài tài liệu và câu trả lời. Các phần server kiểm tra (cấu trúc, mã tài nguyên, ma trận) đều chặn được đầu ra sai, nhưng phần diễn giải bằng lời của model nhỏ còn sai ý. Muốn chất lượng cao hơn thì dùng Claude API.
- Kết luận: dùng được để demo luồng AI thật không tốn phí. Câu AI sinh **phải** được giảng viên duyệt (app đã bắt buộc). Muốn chất lượng cao hơn thì dùng Claude API hoặc model lớn hơn trên máy có GPU nhiều VRAM hơn.

## AI trên Gemini API
Đo ngày 06/12/2026, backend chạy trên máy cá nhân (`npm run start`) với DB thử đã nạp bộ dữ liệu 9 khóa, gọi Gemini qua Internet bằng gói miễn phí. Model `gemini-3.8-flash` cho các tác vụ nặng, `gemini-3.5-flash-lite` cho các tác vụ nhanh (ADR-007). Gọi qua API thật của app bằng tài khoản demo; token lấy từ bảng `ai_usages`. Khung chat trong lần đo này chạy bằng Gemini (không bật `CHAT_PROVIDER=ollama`).

- **Đo mọi tính năng (cùng kịch bản với T31)** trên khóa "Hệ thống máy tính, mạng và bảo mật" (bài học có nội dung thật, 1.449–5.114 ký tự), mỗi tính năng 1 lần. Kết quả thô ở `docs/do-ai/2026-12-06-tat-ca-tinh-nang-gemini.json`. Vì khóa khác khóa đo Ollama, so sánh chỉ mang tính tương đối.

| Tính năng | Vai trò | Model | Thời gian | Token vào / ra | Ghi chú chất lượng |
|---|---|---|---|---|---|
| Sinh 5 câu bù ô thiếu (tài liệu = nội dung bài học) | Giảng viên | 3.8-flash | 31,7 giây (lần trước đó 12,8) | 5.481 / 1.388 | 5/5 câu vào DRAFT; trộn đủ 3 loại (một đáp án, nhiều đáp án, đúng/sai); mỗi câu có đoạn căn cứ chép đúng bài học |
| Rà soát 10 câu chờ duyệt | Giảng viên | 3.8-flash | 6,8 giây | 2.893 / 321 | Gắn cờ 2 câu DUPLICATE, đúng là 2 cặp trùng ý giữa hai lượt sinh; 8 câu còn lại không bị cảnh báo |
| Viết giải thích còn thiếu | Giảng viên | 3.5-flash-lite | 2,3 giây | 5.028 / 601 | Đề xuất cho 10 câu, không bản nào bị loại; 10 bản đọc lại đều khớp đáp án đã đánh dấu |
| Đề xuất ma trận đề (10 câu, 15 phút) | Giảng viên | 3.8-flash | 9,7 giây (lần trước đó 4,0) | 422 / 367 | Qua kiểm tra của server, phủ 6 nhóm chủ đề |
| Giải thích đáp án | Học viên | 3.5-flash-lite | 1,1 giây | 1.595 / 150 | Nói rõ "Bài học chưa nói tới ý này. Theo kiến thức chung:" rồi giải thích từng phương án, nội dung đúng |
| Lời khuyên theo điểm yếu | Học viên | 3.5-flash-lite | 1,2 giây | 88 / 204 | Khen quá mức: "đã nắm rất vững" khi học viên mới làm 1 câu |
| Bộ câu cá nhân 5 câu từ bài học | Học viên | 3.8-flash | 16,8 giây (lần trước đó 13,1) | 905 / 1.348 | 5/5 câu qua kiểm tra cấu trúc |
| Chat một lượt kèm ngữ cảnh bài học | Học viên | 3.8-flash | 16,0 giây (lần trước đó 5,5) | 837 / 384 | Tóm tắt đúng ý bài "Kiến trúc máy tính" |
| Đề thi thử từ yêu cầu "5 câu, 10 phút, dễ" | Học viên | 3.5-flash-lite | 1,0 giây | 329 / 72 | Đúng 5 câu, 10 phút, mức dễ; cả 5 câu dồn vào một chủ đề vì yêu cầu không nêu chủ đề |
| Nhận xét + kế hoạch 7 ngày | Học viên | 3.5-flash-lite | 1,5 giây | 333 / 360 | 7/7 mục trỏ đúng bài học/đề có thật; nhận xét khớp số liệu (0/5 câu); ngày 3, 4, 6 ôn chủ đề không bị sai |

  Thời gian của `gemini-3.8-flash` dao động mạnh giữa hai lần chạy cách nhau 1 phút (sinh câu 12,8 và 31,7 giây; chat 5,5 và 16,0 giây). Lần chạy đầu rơi vào lúc hạn mức ngày của `gemini-3.5-flash-lite` đã hết (đặt lại lúc 08:00 UTC): giải thích đáp án và lời khuyên trả bản dự phòng, viết giải thích và đề thi thử trả 503 có hướng dẫn, không có lỗi 500.

- **Sinh câu hỏi từ tài liệu HTTP** (`backend/scripts/fixtures/http.md`, cùng tài liệu với lần đo T20), 3 lần × 10 câu, độ khó trung bình, mỗi lần một khóa mới. Kết quả từng câu ở `docs/do-ai/2026-12-06-sinh-cau-ra-soat-gemini.json`.
  - 3 lần thành công mất 14,9 / 10,1 / 11,8 giây; token vào 762, ra 2.340 / 1.889 / 1.906. Thêm 1 lần khác bị hết giờ 120 giây, app trả 503 "AI phản hồi quá lâu" (1 trên 4 lần gọi).
  - Câu dùng được ngay, không phải sửa (Claude Code chấm theo cùng tiêu chí với T20: đúng theo tài liệu, một đáp án đúng rõ ràng, phương án nhiễu hợp lý, không sai thuật ngữ): **8, 10, 10 trên 10** (Ollama `qwen2.5:3b`: 1, 7, 5). Không câu nào sai kiến thức; 2 câu của lần 1 có phương án nhiễu vô lý ("Cổng 3600", "Cổng 500"; "Cấu hình thêm mã trạng thái 2xx" để giữ phiên đăng nhập).
  - Mỗi lần trộn đủ ba loại: 5–6 câu một đáp án, 2–3 câu nhiều đáp án, 2 câu đúng/sai (`qwen2.5:3b` chỉ ra loại một đáp án). Không có câu trùng ý trong cùng một lần.
- **AI rà soát câu hỏi**, bộ 10 câu cố tình sai (`review-10.json`) và 5 câu đúng (`review-good-5.json`), mỗi lần một khóa mới.
  - Bộ 10 câu sai: gọi 5 lần, **chỉ 2 lần thành công** (115,8 và 40,6 giây; token 773 / 500). 3 lần lỗi: Gemini báo lỗi tạm thời (503 sau 4,0 giây), hết giờ 120 giây, và vượt hạn mức theo phút (429 sau 3,6 giây). App trả 503 kèm "Bạn vẫn duyệt câu hỏi bình thường được" ở cả 3 lần.
  - Hai lần thành công: **đúng loại lỗi 9/10 cả hai lần** (Ollama: 3, 3, 4). Câu bị sót là câu thứ hai của cặp trùng ý (HTTPS cổng 443); câu còn lại của cặp được gắn DUPLICATE nhưng ghi chú nói trùng với câu 1 thay vì câu 10.
  - Bộ 5 câu đúng: 3/3 lần thành công (21,0 / 22,4 / 41,8 giây), **không cảnh báo nhầm câu nào** (Ollama: 2, 2, 5 trên 5).
- Kết luận: chất lượng sinh câu và rà soát của Gemini cao hơn rõ so với `qwen2.5:3b`, đủ để rà soát giúp lọc câu thật. Đổi lại, gói miễn phí không ổn định: thời gian dao động gấp 2–3 lần và có lần hết giờ hoặc vượt hạn mức, nên các thông báo dự phòng của app là cần thiết. Trước buổi demo nên gọi thử từng tính năng. Hạn mức ngày đặt lại lúc 08:00 UTC (15:00 giờ Việt Nam); nếu trong ngày đã gọi nhiều (ví dụ dựng bộ dữ liệu) thì hạn mức có thể hết trước giờ demo.

### Trước và sau khi stream, rút ngữ cảnh, sinh sẵn giải thích (16/12/2026)

Đo bằng `backend/scripts/ai-bench.ts`, gọi qua API thật của app như các lần trước. Script đo ngày 06/12 không được lưu trong repo nên script này viết lại theo đúng kịch bản cũ: bù 5 câu, bộ cá nhân 5 câu từ bài "Kiến trúc máy tính", 3 lần × 10 câu từ `http.md`; thêm bước nộp bài ôn 3 câu sai rồi bấm "Giải thích". Kết quả thô ở `docs/do-ai/2026-12-16-stream-truoc-sau-gemini.json`.

Hôm đo Gemini chậm và hay quá tải hơn hẳn ngày 06/12, nên **bản cũ (commit `30e1243`) được đo lại trong cùng buổi** để so cho công bằng.

**Với `gemini-3.8-flash`** (model đang dùng để sinh câu) chỉ đủ số cho một lượt bù câu, vì gói miễn phí giới hạn 20 lượt/ngày cho model này và hết giữa buổi:

| Sinh 5 câu bù ô thiếu | 06/12 | Bản cũ, 16/12 | Bản mới, 16/12 |
|---|---|---|---|
| Token vào | 5.481 | 5.484 | **1.787** (giảm 67%) |
| Token ra | 1.388 | 1.236 | 1.156 |
| Tổng thời gian | 12,8 và 31,7 giây | 89,7 giây | 117,5 giây |

Bốn lượt còn lại đều lỗi ở cả hai bản (bản cũ: 3 lần hết giờ 120 giây, 1 lần 503; bản mới: 1 lần 503, 3 lần 429 vì hết hạn mức). **Chưa có số stream với `gemini-3.8-flash`**; cần chạy lại script sau khi hạn mức đặt lại (15:00 giờ Việt Nam).

**Với `gemini-3.5-flash-lite`** (đặt `GEMINI_MODEL=gemini-3.5-flash-lite` cho cả hai bản): bản cũ 2 vòng, bản mới 6 vòng (hai vòng cuối là bản hoàn chỉnh, có route stream riêng). Số trong bảng là trung vị (nhỏ nhất – lớn nhất) của các lượt thành công.

| Tác vụ | Chỉ số | Trước | Sau |
|---|---|---|---|
| 10 câu từ `http.md` | Thấy câu đầu tiên | 7,8 giây (5,4–12,2) | **2,6 giây** (1,0–6,9) |
| | Xong cả bộ | 7,8 giây (5,4–12,2) | 10,7 giây (7,4–17,5) |
| | Token vào / ra mỗi lượt không bị ngắt | 772 / 1.353–1.440 | 772 / 2.053–2.266 |
| | Lượt trọn vẹn | 4/6 | 11/18 |
| Bộ cá nhân 5 câu | Thấy câu đầu tiên | 8,1 giây (1 lượt) | **5,8 giây** (2,2–9,1) |
| | Xong cả bộ | 8,1 giây (1 lượt) | 8,8 giây (4,3–16,9) |
| | Lượt trọn vẹn | 1/2 | 5/6 |
| | Token vào / ra mỗi lượt không bị ngắt | 905 / 1.278 | 905 / 1.210–1.286 |
| Bù 5 câu (không stream) | Xong cả bộ | 9,3 giây (9,1–9,5) | 10,7 giây (8,2–10,9) |
| | Lượt trọn vẹn | 2/2 | 3/6 |
| | Token vào | 5.484 | **1.787** |
| Bấm "Giải thích" sau khi nộp bài | Thời gian chờ | 6,2 giây (3,2–8,2) | **0,01 giây** (7–15 ms) khi đã sinh sẵn |

- Stream giúp **thấy câu đầu sớm hơn**, không làm cả bộ xong nhanh hơn. Với 10 câu, tổng thời gian còn tăng: ở mức `MINIMAL` model viết dài hơn mức `LOW` (khoảng 2.100 so với 1.400 token ra), và lượt bị ngắt phải hỏi lại tốn thêm một lần sinh.
- **`MINIMAL` không áp dụng được cho `gemini-3.8-flash`**: API trả HTTP 400 "Thinking level MINIMAL is not supported for this model". Client gửi `LOW`, mức thấp nhất model này nhận và cũng là mức đã dùng trước đó, nên với model hiện tại thay đổi này chưa có tác dụng. Đổi sang model nhận `MINIMAL` thì tự có hiệu lực.
- Ngữ cảnh bài học giới hạn 5.000 ký tự, tương đương khoảng 1.370 token (đo bằng `countTokens`: 3,6–3,7 ký tự/token với tiếng Việt). Bài ngắn hơn giới hạn thì token không đổi, như bộ cá nhân ở trên.
- **Lỗi tìm ra nhờ lần đo này:** khi quá tải, Gemini chèn lỗi 503 vào giữa stream (HTTP vẫn 200). Lúc đầu client bỏ qua dòng đó, nên 5/10 lượt báo nhầm "danh sách chưa hoàn chỉnh". Nay client nhận ra, hỏi lại một lần, giữ các câu đã giao và cộng token của cả hai lượt. Khung chat cũng được sửa cùng lỗi. Bảng trên chỉ tính các vòng sau khi sửa.
- Lượt bị Gemini ngắt hai lần vẫn báo lỗi, nhưng các câu đã hiện được giữ lại (bản cũ mất cả bộ). Token của lượt lỗi được ghi vào `ai_usages` và tính vào ngân sách; bản cũ ghi 0.
- Người dùng bấm Hủy hoặc đóng trang thì lời gọi Gemini bị ngắt. Thử thật trên trình duyệt: hủy sau 1 và 2 câu thì các câu đó được giữ lại, `ai_usages` ghi "Người dùng đã hủy" kèm token đã tốn (268 và 443 token ra thay vì khoảng 1.200).
- Sinh sẵn giải thích cho 3 câu sai xong sau 9,8–17,2 giây ở 5/6 vòng. Vòng còn lại vượt hạn mức phút nên chưa xong trong 60 giây; học viên bấm "Giải thích" lúc đó vẫn được AI trả lời trực tiếp (4,4–7,2 giây).
