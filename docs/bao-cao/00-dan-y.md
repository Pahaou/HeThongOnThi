# Dàn ý báo cáo đồ án: Hệ thống học tập và ôn thi trực tuyến tích hợp AI (HTON)

Bản nháp ngày 02/12/2026, chờ duyệt. Trường chưa có mẫu, nên dàn ý theo cấu trúc đồ án Công nghệ phần mềm thông dụng; mỗi chương viết thành một file riêng trong `docs/bao-cao/` để sắp xếp lại dễ khi có mẫu.

Quy ước: mọi con số trong báo cáo lấy từ tài liệu ghi ở cột "Nguồn"; chỗ ghi **[cần bổ sung]** là chưa có dữ liệu thật, không được tự điền.

---

## Mở đầu (`01-mo-dau.md`, ~2 trang)
1. Lý do chọn đề tài: thi trực tuyến cần chịu được mất mạng, tải trang, tắt server; giảng viên mất nhiều thời gian soạn và rà soát câu hỏi; học viên cần ôn có định hướng. AI tạo sinh giúp được, nhưng phải kiểm soát để không làm sai lệch đánh giá.
2. Mục tiêu: các FR-01..FR-30 và NFR-01..NFR-10 trong [dac-ta.md](../dac-ta.md).
3. Đối tượng và phạm vi: 4 tác nhân (khách, học viên, giảng viên, quản trị); trong và ngoài phạm vi (mục 1 đặc tả); lý do mở rộng phạm vi AI ở GĐ7.
4. Phương pháp: phát triển theo giai đoạn (tag v0.1–v1.0), quyết định kiến trúc ghi bằng ADR, kiểm thử tự động trong CI, đo tải bằng k6.
5. Bố cục báo cáo.

## Chương 1. Tổng quan (`02-chuong-1.md`, ~8 trang)
| Mục | Nội dung | Nguồn |
|---|---|---|
| 1.1 Bài toán | Học, ôn và thi trực tuyến trong một hệ thống; yêu cầu đặc thù của thi chính thức (giữ giờ ở server, phục hồi sự cố, giám thị) | dac-ta.md mục 1–2 |
| 1.2 Khảo sát hệ thống tương tự | So sánh 2–3 hệ thống (vd. Moodle Quiz, một nền tảng ôn thi trắc nghiệm trong nước) về thi offline, giám thị, AI | **[cần bổ sung]**: chưa khảo sát, cần đọc tài liệu chính thức của từng hệ thống |
| 1.3 AI tạo sinh trong giáo dục | Cơ hội (soạn câu, giải thích, cá nhân hóa) và rủi ro (sai kiến thức, lộ đề, gian lận, prompt injection) | **[cần bổ sung]** tài liệu tham khảo; rủi ro đối chiếu với nguyên tắc ở dac-ta.md mục 7 |
| 1.4 Tác nhân và yêu cầu | Bảng tác nhân; tóm tắt FR theo nhóm (học tập, ngân hàng câu hỏi, thi, giám thị, AI giảng viên, AI học viên); NFR | dac-ta.md mục 2–4 |
| 1.5 Phạm vi và thứ tự cắt | Trong/ngoài phạm vi, tùy chọn camera đã cắt, thứ tự cắt khi trễ | dac-ta.md mục 1, 6 |

## Chương 2. Công nghệ sử dụng (`03-chuong-2.md`, ~10 trang)
Mỗi công nghệ: vai trò trong hệ thống, lý do chọn, phương án đã cân nhắc (trích ADR).
| Mục | Nội dung | Nguồn |
|---|---|---|
| 2.1 Kiến trúc tổng thể | SPA + REST + WebSocket + hàng đợi | kien-truc.md |
| 2.2 Frontend | React + TypeScript + Vite; IndexedDB cho bài thi offline | kien-truc.md, ADR-002 |
| 2.3 Backend | NestJS: module, guard (JWT, vai trò, rate limit, khóa AI giờ thi), validation | kien-truc.md, ADR-004, ADR-006 |
| 2.4 Cơ sở dữ liệu | PostgreSQL 16 + Prisma; jsonb cho đề đóng băng; ràng buộc CHECK cho câu cá nhân | ADR-001, erd.md |
| 2.5 Hàng đợi và realtime | Redis 7 + BullMQ (chấm bài), Socket.IO (giám thị) | ADR-003 |
| 2.6 Mô hình ngôn ngữ lớn | Gemini API (`gemini-3.8-flash` cho tác vụ nặng và chat, `gemini-3.5-flash-lite` cho tác vụ ngắn); structured output bằng JSON schema; streaming SSE; đọc PDF; không tra web; lý do bỏ Claude; Ollama bỏ cho mọi tính năng trừ khung chat (giữ vì dữ liệu cá nhân) | ADR-005, ADR-006, ADR-007 |
| 2.7 Triển khai | Docker Compose, Caddy (HTTPS tự động), sao lưu | trien-khai.md |
| 2.8 Kiểm thử | Jest (unit, e2e trên Postgres/Redis thật), k6, GitHub Actions | hieu-nang.md, CI |

## Chương 3. Phân tích và thiết kế (`04-chuong-3.md`, ~15 trang)
| Mục | Nội dung | Nguồn |
|---|---|---|
| 3.1 Use case | Sơ đồ tổng quát (đã có Mermaid) + đặc tả use case chính: làm bài thi, giám thị, sinh và duyệt câu AI, đề thi thử AI | dac-ta.md mục 5 |
| 3.2 Kiến trúc | Sơ đồ thành phần, phân lớp module NestJS | kien-truc.md |
| 3.3 Cơ sở dữ liệu | ERD đầy đủ (gồm GĐ7), ghi chú thiết kế | erd.md |
| 3.4 Thiết kế luồng thi chính thức | Đóng băng đề, đồng bộ offline theo `clientSavedAt`, một phiên ghi, nộp idempotent, hàng đợi chấm, quét bài quá hạn; sơ đồ tuần tự thi + phục hồi sự cố | kien-truc.md, ADR-001..003 |
| 3.5 Thiết kế giám thị realtime | Sự kiện vi phạm, phân xử, gia hạn | kien-truc.md, huong-dan.md |
| 3.6 **Thiết kế AI theo vai trò** | | |
| 3.6.1 Nguyên tắc | 8 nguyên tắc (AI chỉ đề xuất, khóa giờ thi, DRAFT/cá nhân, schema, tài liệu là dữ liệu, dự phòng, giới hạn lượt, hai provider) | dac-ta.md mục 7 |
| 3.6.2 Lớp gọi AI | `AiClient` (completeJson / completeText / chat), hàm dùng chung `askJson` / `askList`, lỗi có kiểu, chọn model theo tác vụ | ADR-005, ADR-006, `backend/src/ai/` |
| 3.6.3 AI cho giảng viên | Sinh câu (few-shot, loại trùng, đoạn căn cứ) → rà soát → duyệt hàng loạt; bổ sung giải thích; ma trận đề + sinh bù; tóm tắt kỳ thi; sơ đồ tuần tự "tài liệu → AI đề xuất → giảng viên duyệt" | FR-22..27 |
| 3.6.4 AI cho học viên | Bộ câu cá nhân và phân quyền dữ liệu; đề thi thử AI (AI cấu hình, server chọn câu và chấm); nhận xét + kế hoạch 7 ngày (mã tài nguyên ngắn, server ánh xạ); chat có ngữ cảnh và lịch sử | FR-21, 28..30, ADR-006 |
| 3.6.5 An toàn | Khóa 423 bằng guard dùng chung (quét mọi route `/ai/`), câu cá nhân tách khỏi ngân hàng/đề/thống kê, AI không nhận tên thí sinh, ngữ cảnh do server lấy | ADR-006, NFR-07..09 |

## Chương 4. Cài đặt và kiểm thử (`05-chuong-4.md`, ~15 trang)
| Mục | Nội dung | Nguồn |
|---|---|---|
| 4.1 Môi trường và cấu trúc mã | Thư mục, quy ước nhánh/commit, CI | README, quy-uoc.md |
| 4.2 Giao diện | Ảnh theo vai trò (học viên, giảng viên, giám thị, AI) | huong-dan.md, `docs/img/` |
| 4.3 Chiến lược kiểm thử | Unit (logic thuần: chấm, giờ, ma trận, import, cắt lịch sử chat, đầu ra AI hỏng), e2e trên DB thật với AI giả (`test/fake-ai.ts`) | `backend/src/**/*.spec.ts`, `backend/test/` |
| 4.4 Kết quả kiểm thử | Số test tại thời điểm viết: 111 unit, 126 e2e (08/12/2026); bảng NFR → test tương ứng | **cập nhật số khi chốt bản cuối** |
| 4.5 Hiệu năng | 300 thí sinh: 300/300 vào thi, 0% lỗi, p95 lưu 31 ms, nộp 64 ms, 1800/1800 câu, 300/300 bài chấm | hieu-nang.md |
| 4.6 Kịch bản sự cố | Tắt server giữa kỳ thi (1288/1288 câu, 299/299 bài), rút mạng, hai thiết bị, nộp lặp, sửa đáp án giữa giờ | hieu-nang.md |
| 4.7 Bảo mật | Rà soát và các lỗi đã sửa | bao-mat.md |
| 4.8 Đánh giá AI (số đo cũ, trước khi chuyển sang Gemini) | Trên Ollama `qwen2.5:3b`: sinh câu 1/7/5 trên 10 (trước nâng cấp 3/6/5), rà soát đúng loại lỗi 3–4/10 và báo nhầm 2–5/5, bảng thời gian/token 10 tính năng; nhận xét: phần server kiểm tra chặn được đầu ra sai, phần diễn giải của model nhỏ còn sai ý | hieu-nang.md, `docs/do-ai/` |
| 4.9 Đánh giá AI với Gemini | **[cần bổ sung]**: đã xác nhận key hoạt động (danh sách model HTTP 200, JSON schema và SSE chạy được trên `gemini-3.5-flash-lite` / `gemini-3.8-flash`, 05/12/2026) nhưng chưa đo chất lượng; cần chạy lại cùng bộ đo (`scripts/fixtures/`) với Gemini | ADR-007, hieu-nang.md |
| 4.10 Dữ liệu câu hỏi | Nạp VMLU (MIT): tập test không có đáp án, lấy được 98 câu CNTT, bỏ 15 câu LaTeX | README mục "Dữ liệu câu hỏi" |

## Chương 5. Triển khai và đánh giá (`06-chuong-5.md`, ~6 trang)
| Mục | Nội dung | Nguồn |
|---|---|---|
| 5.1 Triển khai | Cụm production Docker + Caddy trên máy cá nhân; các bước, kiểm tra sau triển khai | trien-khai.md mục 2–3b |
| 5.2 Sao lưu, rollback | Diễn tập rollback 24 giây, khôi phục 10 bảng khớp | trien-khai.md mục 5–6 |
| 5.3 Đối chiếu yêu cầu | Bảng FR/NFR → đạt/chưa → bằng chứng (test, ảnh, số đo) | dac-ta.md, tasks/todo.md |
| 5.4 Giới hạn đã biết | Rate limit trong bộ nhớ chỉ đúng với 1 instance; giới hạn đăng nhập qua Caddy chưa đo trên VPS (T5); camera đã cắt; chưa đo chất lượng AI trên Gemini (số đo cũ là của Ollama); gói miễn phí không được gửi thông tin cá nhân, cần key trả phí khi có học viên thật; chat không tra web (chat chạy Ollama khi `CHAT_PROVIDER=ollama`) | ADR-004, ADR-007, todo.md, hieu-nang.md |

## Kết luận và hướng phát triển (`07-ket-luan.md`, ~2 trang)
- Kết quả đạt được theo mục tiêu.
- Hướng phát triển: VPS + đo T5; đo AI với Gemini; rate limit qua Redis cho nhiều instance; sinh sẵn đề khi công bố kỳ thi (giảm p95 vào thi 2,4 s); hỏi đáp trong bài học có trích dẫn và flashcard (FR-31, FR-32 chưa làm).

## Phụ lục
- A. Tài khoản demo và kịch bản demo ([demo.md](../demo.md)).
- B. Hướng dẫn sử dụng ([huong-dan.md](../huong-dan.md)).
- C. Kết quả đo AI chi tiết (`docs/do-ai/*.json`).

---

## Câu hỏi cần trả lời trước khi viết
1. Trường có quy định số trang, cỡ chữ, cách trích dẫn (APA hay IEEE) không?
2. Có cần chương "Cơ sở lý thuyết" riêng (vd. lý thuyết kiểm thử, LLM) tách khỏi chương Công nghệ không?
3. Mục 1.2 (khảo sát hệ thống tương tự): bạn muốn so sánh với những hệ thống nào?
