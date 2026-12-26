# Spec: Kiểm tra thích ứng và dự đoán điểm — V1

Trạng thái: **đã duyệt** 18/12/2026, kèm 4 điểm sửa của người duyệt (đã đưa vào bên dưới).

Đã chốt: mô hình 1PL; **khóa mềm** trên trang lộ trình; so ngưỡng với điểm dự đoán.

## Mục tiêu
Học viên làm một bài kiểm tra ngắn (15–20 câu) của một khóa và nhận ba thứ:
1. **Điểm dự đoán trên ngân hàng câu hỏi của khóa**, thang 10.
2. Khoảng sai số của điểm đó.
3. Các chủ đề đang kéo điểm xuống.

Mỗi câu tiếp theo được chọn theo năng lực ước lượng hiện tại để đo chính xác nhất. Lộ trình học dùng điểm này để mở khóa học kế tiếp. Thuật toán là toán thuần (IRT), không gọi LLM, và được kiểm chứng bằng mô phỏng 1.000 học viên ảo. Kết quả mô phỏng đưa vào tài liệu.

## Các phần và thứ tự làm
| Mã | Việc | Phụ thuộc |
|---|---|---|
| `irt-core` | File thuần `src/practice/irt.ts`: mô hình, ước lượng năng lực, chọn câu, điều kiện dừng, dự đoán điểm, chủ đề yếu, hiệu chỉnh độ khó. Có unit test | — |
| `adaptive-test` | API, bảng lưu độ khó đã hiệu chỉnh, job hiệu chỉnh, trang làm bài | irt-core |
| `irt-simulation` | `scripts/irt-simulate.ts` mô phỏng 1.000 học viên ảo, ghi kết quả vào docs | irt-core |
| `path-unlock` | `unlockRule` cho `LearningPathCourse`, khóa và mở khóa học trên trang lộ trình | adaptive-test |

Thứ tự làm: irt-core → (adaptive-test, irt-simulation) → path-unlock. Mỗi phần một nhánh và commit riêng theo `docs/quy-uoc.md`.

## Thiết kế thuật toán (`irt-core`)
Mọi hàm đều thuần: không dùng Prisma, không dùng Nest, không có I/O. Hàm ngẫu nhiên nhận qua tham số `Rng` (đã có trong `practice/grading.ts`) để test và mô phỏng lặp lại được.

- **Mô hình: 1PL (Rasch)**, xác suất làm đúng `P = 1 / (1 + e^-(θ - b))`, với θ là năng lực của học viên và b là độ khó của câu.
  - Lý do chọn 1PL thay vì 2PL: mỗi câu chỉ cần ước lượng một tham số, nên 30 lượt làm là đủ ổn. Tham số độ phân biệt `a` của 2PL cần vài trăm lượt mới đáng tin.
  - V1 không có tham số `a` trong code (YAGNI). Khi nâng lên 2PL thì thêm `a` vào `prob`, `information` và `calibrate` (xem mục Ngoài phạm vi).
- **Độ khó ban đầu lấy từ nhãn:** EASY → b = −1, MEDIUM → b = 0, HARD → b = +1.
- **Ước lượng năng lực:** dùng EAP (kỳ vọng hậu nghiệm) với prior θ ~ N(0, 1), tính trên lưới θ từ −4 đến +4, bước 0,05.
  - Sai số chuẩn SE là độ lệch chuẩn hậu nghiệm.
  - Nhờ có prior nên không bị lệch ra vô cực khi học viên làm đúng hết hoặc sai hết.
- **Chọn câu tiếp theo:**
  - Lấy các câu có thông tin Fisher `I = P(1 − P)` lớn nhất tại θ hiện tại. Với 1PL, đó là các câu có b gần θ nhất.
  - Bốc ngẫu nhiên trong 5 câu tốt nhất, để học viên không gặp lại đúng một bộ câu.
  - Ưu tiên chủ đề chưa được hỏi, để có dữ liệu tìm chủ đề yếu.
  - Không lặp câu trong cùng một bài.
- **Điều kiện dừng:**
  - Làm ít nhất 15 câu, nhiều nhất 20 câu.
  - Từ câu 15 trở đi, dừng ngay khi SE ≤ 0,45 (tương đương độ tin cậy khoảng 0,8). *(Sửa lúc code 18/12/2026: bản duyệt ghi 0,35, nhưng mỗi câu 1PL cho tối đa 0,25 đơn vị thông tin nên phương sai hậu nghiệm ≈ 1/(1 + 0,25n). Đạt 0,35 cần từ 29 câu, tức là luôn chạy hết 20 câu. Mô phỏng thử xác nhận mọi bài đều 20 câu. Với 0,45, học viên có câu hỏi khớp năng lực dừng ở 16–17 câu.)*
  - Hết câu để hỏi thì cũng dừng.
- **Điểm dự đoán trên ngân hàng câu hỏi của khóa:** `điểm = 10 × trung bình P(θ) trên toàn bộ câu ACTIVE của ngân hàng chung của khóa`. Đây là điểm kỳ vọng khi làm toàn bộ ngân hàng của khóa. Nó **không** phải điểm thi THPT hay điểm của kỳ thi bên ngoài; giao diện và báo cáo luôn ghi đủ tên này.
  - Khoảng sai số 95% lấy từ phân vị 2,5% và 97,5% của điểm trên phân phối hậu nghiệm của θ. Điểm là hàm tăng theo θ nên phân vị tính đúng.
  - Làm tròn 1 chữ số thập phân.
- **Chủ đề kéo điểm xuống:** với mỗi chủ đề t, tính:
  - `điểm mất_t = 10 × (số câu của t / tổng số câu) × (1 − p̂_t)`.
  - p̂_t = kỳ vọng của mô hình trên các câu của chủ đề t tại θ̂ + (số câu đúng − tổng P của các câu t đã làm) / (số câu t đã làm + 5). Tức là chỉ "co" phần lệch giữa thực tế và mô hình về 0 khi ít dữ liệu. *(Sửa lúc code 18/12/2026: công thức cũ co tỉ lệ đúng thô về kỳ vọng. Vì bài thích ứng chọn câu ở mức học viên đúng khoảng 50%, công thức cũ báo sai rằng học viên giỏi yếu ở mọi chủ đề.)*
  - Dữ liệu là các câu trong bài kiểm tra cộng với 20 câu gần nhất mỗi chủ đề ở các lần ôn khác, cùng quy ước với `mastery.ts`.
  - Trả về 3 chủ đề mất nhiều điểm nhất, kèm số điểm mất.
- **Hiệu chỉnh độ khó** (gọi khi câu có từ 30 lượt làm trở lên, chỉ đếm lần trả lời đầu tiên):
  - Mỗi cặp (học viên, câu) chỉ lấy **lần trả lời đầu tiên** đã chấm. Các lần ôn lại câu đó (ôn câu sai, ôn theo điểm yếu, làm lại) bị loại, vì học viên đã biết đáp án nên câu sẽ trông dễ hơn thật.
  - Ước lượng lại b bằng MAP, với prior N(độ khó theo nhãn, 1).
  - Năng lực của người làm được giữ cố định ở giá trị ước lượng từ toàn bộ câu trả lời của họ trong khóa.
  - Lặp xen kẽ θ ↔ b tối đa 10 vòng (JMLE có prior).
  - Câu dưới 30 lượt giữ độ khó theo nhãn.

## Phần `adaptive-test`
**Dữ liệu** (một migration):
- `PracticeMode` thêm `ADAPTIVE`. Bài kiểm tra là một `PracticeAttempt`. Mỗi câu đã đưa ra là một `PracticeAnswer`. Kết quả cuối lưu vào cột `spec` (JSON) có sẵn: `{ theta, se, predicted, low, high, weakTopics }`. Cột `score` lưu điểm dự đoán.
- Bảng mới `question_calibrations (question_id PK, difficulty_b, responses, calibrated_at)`. Tách khỏi bảng `questions` để việc hiệu chỉnh không làm đổi `updatedAt` của câu hỏi.

**API** (học viên đã ghi danh hoặc chủ khóa; bị khóa 423 khi đang thi chính thức, giống các route ôn tập khác):
- `POST /api/courses/:courseId/adaptive` bắt đầu bài, trả `{ attemptId, question, index }`.
  - Giới hạn **1 bài mỗi 24 giờ mỗi khóa** cho mỗi học viên (đếm từ lúc bắt đầu bài trước). Số giờ đặt qua biến môi trường `ADAPTIVE_COOLDOWN_HOURS` (mặc định 24). Chưa hết hạn thì trả 429 kèm thời điểm được làm lại. Bài dở dang không tính là bài mới.
  - Ngân hàng chung có dưới 20 câu ACTIVE thì trả 400.
  - Đang có bài dở thì trả lại câu đang chờ, không tạo bài mới.
- `POST /api/practice/:id/adaptive/answer` với body `{ questionId, selectedOptionIds }`.
  - Chỉ nhận câu trả lời cho câu đang chờ; câu khác hoặc trả lời lần hai thì trả 409.
  - Trả `{ done: false, question, index }` hoặc `{ done: true, result }`.
  - Server tính lại θ từ các câu trả lời đã lưu trong DB, client không gửi θ lên.
- `GET /api/courses/:courseId/adaptive/latest` trả kết quả gần nhất, điểm cao nhất và thời điểm được làm bài tiếp (dùng cho trang khóa học và lộ trình).
- Đáp án và giải thích chỉ hiện sau khi xong bài, giống thi thử.

**Hiệu chỉnh:**
- Job BullMQ chạy mỗi ngày (cùng cách với `TokenCleanupProcessor`). Có thể chạy tay bằng `npm run irt:calibrate`.
- Chỉ dùng câu trả lời đã chấm trong `practice_answers` của câu thuộc ngân hàng chung. Không dùng câu cá nhân.

**Giao diện:**
- Nút "Kiểm tra năng lực" ở trang khóa học. Mỗi lần hiện một câu, kèm dòng "Câu 7 (15–20 câu)".
- Trang kết quả: "Điểm dự đoán trên ngân hàng câu hỏi của khóa: 7,4 (khoảng 6,6 – 8,1)", kèm một dòng giải thích ngắn rằng đây không phải điểm thi THPT, danh sách chủ đề kéo điểm xuống kèm số điểm mất, và nút ôn theo điểm yếu (dùng chế độ có sẵn).

## Phần `irt-simulation`
Script `npm run irt:simulate -- --seed 1 --students 1000` không dùng DB. Ngân hàng câu lấy từ bộ dữ liệu thật trong `prisma/dataset/*.json` (nhãn độ khó và chủ đề thật), chạy trên 2 khóa:
- **Hóa học THPT:** 1.890 câu, 8 chủ đề, ngân hàng lớn.
- **Hệ thống máy tính, mạng và bảo mật:** 172 câu, 6 chủ đề, ngân hàng nhỏ.

Học viên ảo có θ ~ N(0, 1). Mỗi học viên có thêm độ lệch theo chủ đề ~ N(0; 0,5), để biết chủ đề yếu thật của họ. Chạy 3 kịch bản:
1. **Đúng mô hình:** độ khó thật trùng với nhãn.
2. **Thực tế, chưa hiệu chỉnh:**
   - Độ khó thật = độ khó theo nhãn + nhiễu N(0; 0,7).
   - Độ phân biệt thật a ~ U(0,6; 1,8).
   - Có đoán mò với xác suất 1/số phương án.
   - Mô hình vẫn dùng độ khó theo nhãn.
3. **Thực tế, đã hiệu chỉnh:** như kịch bản 2, nhưng trước đó cho mỗi câu đủ 30 lượt làm giả lập rồi chạy hiệu chỉnh.

Kịch bản 2 và 3 kiểm tra xem mô hình đơn giản có chịu được dữ liệu "bẩn" hơn giả định của nó không.

**Các chỉ số đo** (đều trên thang 10; "điểm thật" là điểm kỳ vọng khi học viên ảo làm toàn bộ ngân hàng theo tham số thật):
- MAE, RMSE, độ lệch trung bình.
- Tỉ lệ khoảng 95% chứa điểm thật, độ rộng khoảng trung bình.
- Số câu trung bình mỗi bài.
- Tỉ lệ chủ đề yếu nhất thật nằm trong 3 chủ đề được báo.
- **So sánh với cách thường:** làm 20 câu ngẫu nhiên, điểm = 10 × số câu đúng / 20.

Script ghi kết quả ra `docs/do-irt/<ngày>-mo-phong.json` (kèm seed). Tài liệu `docs/do-irt/mo-phong.md` chép số liệu từ file đó, không làm tròn tay.

## Phần `path-unlock`
- **Khóa mềm:** chỉ khóa trên trang lộ trình. Trang ẩn nút "Vào học" và hiện yêu cầu mở khóa. Ghi danh và học từ danh mục khóa học vẫn được, API ghi danh không đổi, vì một khóa có thể nằm trong nhiều lộ trình.
- `LearningPathCourse` thêm cột `unlock_rule` (JSON, null = mở sẵn). V1 chỉ có một loại: `{ "type": "ADAPTIVE_SCORE", "minScore": 6 }`, nghĩa là mở khóa này khi **điểm dự đoán cao nhất** của học viên ở **khóa đứng ngay trước trong lộ trình** đạt từ `minScore` trở lên. Dùng điểm cao nhất, không dùng điểm gần nhất, để một lần làm kém không khóa lại khóa đã mở.
  - Kiểm tra bằng DTO: `minScore` từ 0 đến 10, bước 0,5.
  - Khóa đầu tiên của lộ trình không được đặt luật.
- Người quản lý lộ trình đặt luật qua `PUT /api/manage/paths/:id/courses/:courseId/unlock-rule` với body `{ minScore }`; gửi `{ minScore: null }` để bỏ luật. *(Sửa lúc code: body JSON chỉ là `null` bị bộ đọc JSON của Express từ chối.)* Endpoint mới, không đổi định dạng của `setCourses` đang có.
- **`setCourses` giữ luật theo `courseId`.** Hiện `setCourses` xóa hết rồi tạo lại các dòng; sau khi sửa, luật của khóa còn trong danh sách được giữ nguyên khi đổi thứ tự. Khóa bị chuyển lên vị trí đầu thì bị xóa luật, vì không có khóa trước. Khóa bị bỏ khỏi lộ trình thì mất luật theo dòng của nó.
- `GET /api/paths/:slug` trả thêm cho mỗi khóa: `locked`, `unlockRule`, `prevBestScore` (điểm dự đoán cao nhất ở khóa trước, nếu có). Trang lộ trình hiện ổ khóa kèm dòng "Cần điểm dự đoán trên ngân hàng câu hỏi của khóa X từ 6 — Kiểm tra ngay".

## Lệnh
- Backend: `npm test`, `npm run test:e2e`, `npm run lint`, `npx tsc --noEmit -p tsconfig.json`
- Frontend: `npm run build`
- Mô phỏng: `npm run irt:simulate -- --seed 1 --students 1000`

## Kiểm thử
- **Unit test cho `irt.ts`:**
  - P(θ = b) = 0,5.
  - θ tăng khi làm đúng, giảm khi làm sai.
  - Làm đúng hết hay sai hết thì θ vẫn hữu hạn.
  - SE giảm dần theo số câu.
  - Câu được chọn có b gần θ.
  - Dừng đúng ở 15 hoặc 20 câu.
  - Điểm dự đoán nằm trong 0–10 và low ≤ điểm ≤ high.
  - Hiệu chỉnh tìm lại được b gần đúng trên dữ liệu sinh từ b đã biết.
  - Chủ đề yếu có "co" về mô hình khi ít dữ liệu.
- **E2E `test/adaptive.e2e-spec.ts`:**
  - Luồng đủ 15–20 câu.
  - Học viên chưa ghi danh bị 403; khi đang thi chính thức bị 423.
  - Trả lời câu không phải câu đang chờ hoặc trả lời lặp bị 409, và không đổi kết quả.
  - Ngân hàng dưới 20 câu thì 400.
  - Không lộ `isCorrect` trước khi xong bài.
  - Kết quả không có câu cá nhân.
  - Job hiệu chỉnh chỉ cập nhật câu có từ 30 lượt, và chỉ đếm lần trả lời đầu tiên của mỗi (học viên, câu). Ví dụ: 29 người làm lần đầu cộng 10 lần ôn lại thì chưa đủ 30.
  - Bắt đầu bài thứ hai trong vòng 24 giờ ở cùng khóa bị 429. Khóa khác vẫn làm được. Bài dở thì tiếp tục được.
  - `unlockRule`:
    - Khóa sau bị khóa, rồi được mở khi đạt điểm.
    - Mở theo điểm cao nhất: làm lại được điểm thấp hơn thì khóa vẫn mở.
    - Khóa đầu tiên không được đặt luật (400); người không quản lý lộ trình bị 403.
    - Ghi danh từ danh mục khóa học vẫn được, vì là khóa mềm.
  - `setCourses`:
    - Đổi thứ tự thì luật vẫn đi theo đúng khóa.
    - Khóa bị chuyển lên đầu thì mất luật.
    - Bỏ một khóa rồi thêm lại thì không còn luật cũ.
- **Mô phỏng:** cố định seed, có một test chạy nhanh với 50 học viên để bắt lỗi khi refactor.

## Tiêu chí hoàn thành
- Tất cả lệnh kiểm tra ở mục Lệnh đều xanh.
- `irt.ts` không import Prisma, Nest hay thư viện mới nào.
- Mô phỏng 1.000 học viên trên 2 ngân hàng × 3 kịch bản đã chạy thật, số liệu nằm trong docs kèm seed. Ở kịch bản "đúng mô hình":
  - MAE của bài thích ứng nhỏ hơn MAE của cách 20 câu ngẫu nhiên.
  - Tỉ lệ khoảng 95% chứa điểm thật nằm trong 90–98%.
  - Với kịch bản 2 và 3, ghi đúng số đo được, kể cả khi xấu, kèm nhận xét.
- Mọi chỗ hiển thị và báo cáo đều ghi "điểm dự đoán trên ngân hàng câu hỏi của khóa", không gọi là điểm thi THPT.
- Các tính năng đang chạy không bị ảnh hưởng: đóng băng đề, offline/IndexedDB, giám thị realtime, hàng đợi chấm, các chế độ ôn tập hiện có.

## Ranh giới
- **Luôn:** thuật toán nằm trong file thuần có unit test; server tự tính θ; mọi con số trong docs lấy từ lần chạy thật.
- **Hỏi trước:** thêm thư viện (dự kiến không cần, chỉ dùng `Math`); thêm bảng ngoài `question_calibrations`; commit, push.
- **Không bao giờ:** gọi LLM trong phần này; dùng dữ liệu bài thi chính thức để hiệu chỉnh (V1); đụng vào luồng thi chính thức.

## Ngoài phạm vi (để V2)
- **2PL hoặc 3PL thật** (ước lượng `a` và hệ số đoán mò): cần nhiều lượt làm hơn, chỉ làm khi đã có đủ dữ liệu.
- **Hiệu chỉnh bằng dữ liệu thi chính thức:** dữ liệu tốt hơn, nhưng đáp án nằm trong bản đóng băng `attempt_questions`.
- **IRT đa chiều** (mỗi chủ đề một θ riêng).
- **Giới hạn số lần một câu bị lộ** ngoài cách bốc ngẫu nhiên trong top 5.
- **Thêm loại luật mở khóa khác:** theo % bài đã học, theo điểm thi thử.

## Câu hỏi đã chốt
1. Mô hình 1PL ở V1.
2. Khóa mềm: chỉ khóa trên trang lộ trình, không chặn ghi danh.
3. So `minScore` với điểm dự đoán (không dùng cận dưới), lấy **điểm cao nhất** ở khóa trước.
