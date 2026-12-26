# Đặc tả yêu cầu (bản nháp tuần 1, cập nhật 02/12/2026: mở rộng AI; 08/12/2026: vai trò và trạng thái tài khoản; 18/12/2026: đăng nhập Google, khóa học có phí)

Hệ thống học tập và ôn thi trực tuyến tích hợp AI. Đồ án chuyên ngành Công nghệ phần mềm, 14 tuần, một người thực hiện.

## 1. Phạm vi
**Trong phạm vi:** học khóa học, ngân hàng câu hỏi, ôn tập và thi thử, thi chính thức có phục hồi sự cố, giám thị realtime, các tính năng AI theo vai trò (FR-18..FR-30) tuân theo nguyên tắc ở mục 7.

**Lý do mở rộng phạm vi AI (12/2026):** bản đầu giới hạn đúng 3 tính năng AI để giữ an toàn tiến độ. Đến 01/12 các FR-01..FR-20 và NFR-01..06 đã xong, cụm production đã chạy thật (tag `v1.0`), và có AI miễn phí để demo (khi đó là Ollama chạy trên máy; từ ADR-007 là gói miễn phí của Gemini API). Đề tài là hệ thống học tập *tích hợp AI*, nên phần thời gian còn lại dùng để đưa AI vào luồng làm việc thật của cả giảng viên lẫn học viên. Mọi tính năng mới vẫn theo ADR-005 (luôn có dự phòng) và ADR-006 (phân quyền dữ liệu AI), nên không đụng tới phần lõi thi cử.

**Tùy chọn (làm nếu còn thời gian):** giám sát qua camera.

**Thêm 12/2026** ([spec](specs/google-va-payos.md), [thanh toán VNPay](specs/vnpay-thay-payos.md)): đăng nhập bằng Google (FR-33) và bán khóa học có phí qua VNPay sandbox (FR-34).

**Ngoài phạm vi:** ứng dụng di động, livestream; hoàn tiền, mã giảm giá, hóa đơn VAT.

## 2. Tác nhân
| Tác nhân | Mô tả |
|---|---|
| Khách | Xem danh sách khóa học, đăng ký tài khoản |
| Học viên | Học, ôn tập, thi thử, thi chính thức |
| Giảng viên | Quản lý khóa học, câu hỏi, kỳ thi; giám thị; duyệt câu hỏi AI |
| Admin | Duyệt giảng viên, ngưng và mở lại tài khoản; xem, duyệt đăng, ẩn/hiện, khóa khóa học; duyệt yêu cầu xóa khóa; ẩn/hiện, xóa lộ trình; xử lý sự cố và bảo trì |

Tự đăng ký được với vai trò học viên (dùng ngay) hoặc giảng viên (`PENDING`, chờ admin duyệt); admin cũng cấp được tài khoản giảng viên dùng ngay. Vai trò không đổi được; không ai tự đăng ký làm admin. Tài khoản có trạng thái `PENDING`, `ACTIVE` hoặc `DISABLED` ([ADR-008](decisions/ADR-008-vai-tro-va-trang-thai-tai-khoan.md), [ADR-013](decisions/ADR-013-avatar-va-lien-ket-google.md)); tài khoản chờ duyệt hoặc bị ngưng không đăng nhập được (403 `ACCOUNT_PENDING` hoặc `ACCOUNT_DISABLED`). Hệ thống không có chức năng xóa tài khoản.

### Quyền theo vai trò
Quyền kiểm ở backend (`@Roles` và kiểm chủ khóa học); giao diện chỉ ẩn menu theo.

| Việc | Khách | Học viên | Giảng viên | Admin |
|---|---|---|---|---|
| Xem trang chủ `/`, danh mục `/courses`, lộ trình, khóa học đã công bố | Có | Có | Có | Có |
| Xem khóa học và lộ trình nháp, bài học của khóa nháp | Không | Không | Của mình | Của mọi người |
| Ghi danh, học, ôn tập, thi thử, bộ câu cá nhân AI | Không | Có | Có | Không |
| Thi chính thức | Không | Có | Không | Không |
| Tạo, sửa khóa học, lộ trình, câu hỏi, đề ôn, kỳ thi; giám thị, kết quả kỳ thi | Không | Không | Của mình | Không |
| Duyệt, từ chối đăng khóa học và bản sửa | Không | Không | Gửi duyệt khóa của mình | Của mọi người |
| Ẩn/hiện khóa học đã đăng | Không | Không | Không | Của mọi người |
| Ẩn/hiện lộ trình | Không | Không | Của mình | Của mọi người |
| Khóa, mở khóa khóa học vi phạm | Không | Không | Không | Của mọi người |
| Xóa khóa học | Không | Không | Gửi yêu cầu xóa khóa của mình, chờ admin duyệt | Chỉ khi giảng viên đã gửi yêu cầu |
| Báo lỗi hệ thống, nhắn tin với admin | Không | Có | Có | Không |
| Hộp thư của mọi người, phản hồi cả sự cố | Không | Không | Không | Có |
| Chuông thông báo, thông báo đẩy | Không | Có | Có | Không |
| Xử lý sự cố, bật/tắt bảo trì tạo khóa học | Không | Không | Không | Có |
| Xóa lộ trình | Không | Không | Của mình | Của mọi người |
| Duyệt, ngưng, mở lại tài khoản; xem danh sách người dùng | Không | Không | Không | Có |
| Trợ lý AI chat | Không | Có | Có | Không |

Ghi chú: khóa học đã có bài thi chính thức hoặc đã có đơn mua không xóa được (409), chỉ ẩn. Khóa có phí: ghi danh khi chưa có đơn đã trả bị 402; người đã ghi danh trước khi khóa có giá vẫn học bình thường. Chỉ giảng viên chủ khóa đặt giá, admin chỉ xem. Khóa bị ẩn thì học viên, kể cả người đã ghi danh, không mở và không ôn tập được (404); tiến độ giữ nguyên, hiện lại là học tiếp. Kỳ thi chính thức của khóa vẫn chạy theo lịch. Khóa chỉ được đăng khi admin duyệt; sửa khóa đã đăng thì sửa trên bản sửa rồi gửi duyệt; xóa khóa là xóa mềm ([ADR-010](decisions/ADR-010-duyet-khoa-hoc-va-ban-sua.md)). Khi bảo trì tạo khóa học, `POST /manage/courses` trả 503, lưu nháp và việc học, thi vẫn chạy ([ADR-009](decisions/ADR-009-su-co-bao-tri-va-luu-nhap.md)). Ngưng tài khoản bị từ chối (409) khi người đó đang làm bài thi chính thức. Tìm kiếm khóa học và câu hỏi không phụ thuộc cách đặt dấu thanh ("Hoá" và "Hóa" ra cùng kết quả). Trang `/` chỉ hiện cho khách; người đã đăng nhập được chuyển tới `/courses` (admin tới `/admin/users`).

## 3. Yêu cầu chức năng
| Mã | Yêu cầu | Tác nhân | GĐ |
|---|---|---|---|
| FR-01 | Đăng ký, đăng nhập, làm mới token, đăng xuất | Tất cả | 1 |
| FR-02 | Phân quyền theo vai trò cho từng API | Hệ thống | 1 |
| FR-03 | CRUD khóa học, chương, bài học (video, bài đọc), tài liệu đính kèm | Giảng viên | 1 |
| FR-04 | Ghi danh, lưu tiến độ, học tiếp từ chỗ dừng | Học viên | 1 |
| FR-05 | Lộ trình học, tìm kiếm khóa học | Khách, học viên | 1 |
| FR-06 | Ngân hàng câu hỏi (một đáp án, nhiều đáp án, đúng/sai), gắn chủ đề và độ khó | Giảng viên | 2 |
| FR-07 | Import câu hỏi từ Excel, báo lỗi theo dòng | Giảng viên | 2 |
| FR-08 | Ôn tập theo chủ đề, xem đáp án ngay; giải thích bằng AI khi học viên bấm | Học viên | 2 |
| FR-09 | Thi thử tính giờ, tự chấm, sinh đề theo ma trận | Học viên | 2 |
| FR-10 | Thống kê điểm mạnh yếu, sổ tay câu sai | Học viên | 2 |
| FR-11 | Tạo kỳ thi: giờ mở/đóng, thời lượng, danh sách thí sinh, xáo trộn câu và đáp án | Giảng viên | 3 |
| FR-12 | Server giữ giờ và chấm điểm, không gửi đáp án đúng xuống client | Hệ thống | 3 |
| FR-13 | Autosave 5-10 giây, lưu tạm IndexedDB khi mất mạng, khôi phục sau F5 | Học viên | 3 |
| FR-14 | Một phiên hoạt động mỗi lượt thi, nộp bài idempotent, hàng đợi chấm | Hệ thống | 3 |
| FR-15 | Gia hạn thời gian có lý do và nhật ký | Giảng viên | 3 |
| FR-16 | Phát hiện chuyển tab, thoát toàn màn hình, copy/paste; ghi log sự kiện | Hệ thống | 3 |
| FR-17 | Màn hình giám thị realtime, đánh dấu hợp lệ / nghi vấn / vi phạm | Giảng viên | 3 |
| FR-18 | AI sinh câu hỏi từ tài liệu, giảng viên duyệt trước khi vào ngân hàng | Giảng viên | 4 |
| FR-19 | AI giải thích đáp án dựa trên bài học liên quan | Học viên | 4 |
| FR-20 | Gợi ý đề ôn theo chủ đề học viên hay sai | Học viên | 4 |
| FR-21 | Trợ lý AI dạng chat cho học viên và giảng viên: nhiều lượt, chữ hiện dần, lưu lịch sử, biết ngữ cảnh trang đang mở (bài học, kết quả ôn tập); khóa trong giờ thi chính thức và thi thử tính giờ | Học viên, Giảng viên | 7 |
| FR-22 | Nâng cấp FR-18: chọn nguồn (bài học, file, đoạn dán), loại câu, số lượng; dùng 2–3 câu cùng chủ đề trong ngân hàng làm mẫu; loại câu trùng; mỗi câu kèm giải thích và trích đoạn tài liệu làm căn cứ | Giảng viên | 7 |
| FR-23 | AI rà soát câu DRAFT và câu import, gắn cờ cảnh báo (nghi sai đáp án, nhiều đáp án cùng đúng, mơ hồ, phủ định kép, trùng ý); chỉ là cảnh báo | Giảng viên | 7 |
| FR-24 | Duyệt câu hỏi hàng loạt: lọc theo cờ cảnh báo, sửa nhanh trong dòng, duyệt hoặc loại nhiều câu | Giảng viên | 7 |
| FR-25 | AI viết giải thích cho câu trong ngân hàng còn thiếu, vào hàng chờ duyệt | Giảng viên | 7 |
| FR-26 | AI đề xuất ma trận đề từ nội dung khóa học; hệ thống kiểm tra ngân hàng đủ câu, chỗ thiếu cho sinh bù bằng AI (DRAFT) | Giảng viên | 7 |
| FR-27 | Sau kỳ thi: AI diễn giải số liệu do server tính (phổ điểm, câu nhiều người sai, chủ đề yếu) và đề xuất nội dung cần dạy lại | Giảng viên | 7 |
| FR-28 | Học viên tự soạn bộ câu cá nhân bằng AI từ bài học đã ghi danh hoặc tài liệu riêng; báo câu sai; đề xuất câu cho giảng viên (vào hàng DRAFT) | Học viên | 7 |
| FR-29 | Tạo đề thi thử từ yêu cầu bằng lời hoặc theo điểm yếu: AI chỉ chuyển yêu cầu thành cấu hình ma trận, server kiểm tra rồi chọn câu và chấm | Học viên | 7 |
| FR-30 | Phân tích sau thi thử từ số liệu thật, kèm kế hoạch ôn 7 ngày gắn với bài học và đề có trong hệ thống | Học viên | 7 |
| FR-31 | *(mở rộng)* Tóm tắt bài học và tạo flashcard từ bài học | Học viên | 7 |
| FR-32 | *(mở rộng)* Hỏi đáp trong bài học: trả lời chỉ dựa trên nội dung khóa học, kèm trích dẫn đoạn bài | Học viên | 7 |
| FR-33 | Đăng nhập, đăng ký bằng Google hoặc Facebook; email phải đã xác minh; người mới chọn vai trò; email trùng tài khoản có sẵn thì phải xác minh trước khi liên kết | Tất cả | 8 |
| FR-34 | Giảng viên đặt giá khóa học (0 là miễn phí); học viên mua qua VNPay; chỉ ghi danh khi IPN có chữ ký hợp lệ | Học viên, giảng viên | 8 |
| FR-35 | Khóa học và bản sửa phải được admin duyệt trước khi đăng; xóa khóa phải được admin đồng ý (ADR-010) | Giảng viên, admin | 9 |
| FR-36 | Bài kiểm tra chương 10 câu cố định, đúng 10/10 mới hoàn thành; bài test cuối khóa gom câu của mọi chương (ADR-011) | Học viên, giảng viên | 9 |
| FR-37 | Hộp thư 2 chiều với admin, gom báo lỗi thành sự cố, bảo trì chức năng tạo khóa (ADR-009, ADR-012) | Tất cả | 9 |
| FR-38 | Chuông thông báo và Web Push cho giảng viên, học viên; tắt được từng loại (ADR-012) | Học viên, giảng viên | 9 |
| FR-39 | San hô lớn theo chuỗi ngày học (ADR-012) | Học viên | 9 |
| FR-40 | Avatar biển hoặc ảnh tự tải lên; Google chép ảnh về server (ADR-013) | Tất cả | 9 |

## 4. Yêu cầu phi chức năng
| Mã | Yêu cầu | Cách kiểm chứng |
|---|---|---|
| NFR-01 | 300 thí sinh đồng thời, nộp cùng lúc không mất bài | Load test k6 (GĐ5) |
| NFR-02 | Mất mạng hoặc F5 giữa giờ thi không mất câu trả lời đã chọn | Kịch bản rút mạng (GĐ5) |
| NFR-03 | Server khởi động lại giữa kỳ thi, thí sinh làm tiếp được | Kịch bản tắt server (GĐ5) |
| NFR-04 | Không API nào trả `is_correct` khi kỳ thi đang diễn ra | Test e2e + rà soát bảo mật |
| NFR-05 | Rate limit đăng nhập và gọi AI | Test e2e |
| NFR-06 | AI lỗi hoặc timeout không làm hỏng chức năng chính, luôn có phương án dự phòng | Test giả lập lỗi AI |
| NFR-07 | Câu cá nhân của học viên chỉ chủ sở hữu thấy; không vào ngân hàng chung, kỳ thi chính thức, thống kê năng lực | Test e2e (học viên A/B, ngân hàng giảng viên, sinh đề thi) |
| NFR-08 | Mọi API AI của học viên trả 423 khi đang trong giờ thi chính thức hoặc thi thử tính giờ | Test e2e |
| NFR-09 | Đầu ra AI có cấu trúc được kiểm tra bằng schema; câu sai định dạng bị loại và báo số câu bị loại; cấu hình đề sai schema bị từ chối | Test e2e với AI giả trả dữ liệu hỏng |
| NFR-10 | Tính năng AI chạy qua Gemini API (khung chat có thể chạy bằng Ollama trên máy khi `CHAT_PROVIDER=ollama`); chat không tra web và giao diện ghi rõ điều này | Test với `fetch` giả; chưa gọi Gemini thật trong CI |

## 5. Use case chính
```mermaid
flowchart LR
    HV([Học viên])
    GV([Giảng viên])
    AD([Admin])
    HV --- UC1[Học khóa học]
    HV --- UC2[Ôn tập / thi thử]
    HV --- UC3[Thi chính thức]
    HV --- UC4[Xem giải thích AI]
    GV --- UC5[Quản lý khóa học]
    GV --- UC6[Quản lý ngân hàng câu hỏi]
    GV --- UC7[Tạo kỳ thi]
    GV --- UC8[Giám thị realtime]
    GV --- UC9[Duyệt câu hỏi AI sinh]
    GV --- UC11[AI rà soát, ma trận đề, tóm tắt kỳ thi]
    HV --- UC12[Bộ câu cá nhân, đề thi thử AI]
    HV --- UC13[Trợ lý AI chat]
    GV --- UC13
    AD --- UC10[Quản lý người dùng]
```

## 6. Thứ tự cắt khi trễ tiến độ
Camera → FR-31, FR-32 (mở rộng) → FR-27, FR-30 → FR-25, FR-26 → FR-23/FR-24. Không cắt FR-13, FR-14, NFR-01..03 và NFR-07..09 (an toàn dữ liệu AI): tính năng AI nào làm thì phải đạt NFR-07..09.

## 7. Nguyên tắc cho mọi tính năng AI
1. AI chỉ **đề xuất**. Chấm điểm, chọn câu cho đề và giữ giờ thi luôn do server làm bằng thuật toán.
2. AI không bao giờ nhận hoặc trả đáp án đúng của kỳ thi chính thức đang diễn ra. Mọi tính năng AI của học viên bị khóa trong giờ thi chính thức và thi thử tính giờ.
3. Câu AI sinh cho giảng viên vào `DRAFT`, duyệt mới có hiệu lực. Câu AI sinh cho học viên là bộ câu **cá nhân**, gắn nhãn "AI tạo – chưa kiểm duyệt", không vào ngân hàng chung, kỳ thi chính thức hay thống kê năng lực.
4. Đầu ra có cấu trúc được kiểm tra bằng schema; câu sai định dạng bị loại và báo số câu bị loại.
5. Tài liệu người dùng tải lên là dữ liệu, không phải lệnh: bọc trong thẻ riêng, prompt dặn bỏ qua mọi chỉ dẫn bên trong.
6. AI lỗi, hết giờ hoặc hết lượt: luôn có dự phòng hoặc thông báo rõ ràng, không trả 500 (ADR-005).
7. Mỗi tính năng có giới hạn lượt riêng (`AI_LIMIT_*`), ghi `ai_usages` kèm tên model và số token.
8. Chạy qua Gemini API (ADR-007); chat không tra web và giao diện ghi rõ. Gói miễn phí không được gửi thông tin cá nhân, nên khung chat (chứa dữ liệu học viên) chạy bằng Ollama trên máy khi `CHAT_PROVIDER=ollama`; các tính năng khác cần key trả phí khi có học viên thật.
