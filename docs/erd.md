# ERD (bản nháp tuần 1)

Bao phủ cả 6 giai đoạn để tránh phải đổi schema lớn về sau. Các bảng đánh dấu `[GĐx]` là giai đoạn bắt đầu dùng.

```mermaid
erDiagram
    users ||--o{ refresh_tokens : has
    users ||--o{ courses : "teaches (instructor)"
    users ||--o{ enrollments : enrolls
    users ||--o{ orders : "mua khóa học"
    courses ||--o{ orders : "được mua"
    courses ||--o{ enrollments : has
    users ||--o{ learning_paths : creates
    learning_paths ||--o{ learning_path_courses : contains
    courses ||--o{ learning_path_courses : "in"
    courses ||--o{ chapters : has
    chapters ||--o{ lessons : has
    lessons ||--o{ attachments : has
    enrollments ||--o{ lesson_progress : tracks
    lessons ||--o{ lesson_progress : "tracked by"
    enrollments ||--o{ chapter_progress : completes
    chapters ||--o{ chapter_progress : "completed by"
    chapters ||--o{ chapter_questions : "10 câu cố định"
    questions ||--o{ chapter_questions : "dùng trong"

    courses ||--o{ topics : has
    topics ||--o{ questions : tags
    questions ||--o{ question_options : has
    users ||--o{ practice_attempts : takes
    practice_attempts ||--o{ practice_answers : has

    exam_blueprints ||--o{ blueprint_rules : "matrix"
    courses ||--o{ exams : has
    exams ||--o{ exam_rules : "matrix (chép từ blueprint)"
    exams ||--o{ exam_candidates : lists
    exam_candidates ||--o{ exam_attempts : makes
    exam_attempts ||--o{ attempt_questions : "frozen paper"
    exam_attempts ||--o{ attempt_events : logs
    exam_attempts ||--o{ time_extensions : extended
    exam_attempts ||--o{ submissions : "idempotent submit"

    users ||--o{ ai_usages : "gọi AI"
    questions ||--o| ai_explanations : "cache giải thích"

    users ||--o{ question_sets : "bộ câu cá nhân [GĐ7]"
    question_sets ||--o{ questions : "câu cá nhân"
    users ||--o{ questions : "owner (null = ngân hàng chung)"
    questions ||--o| ai_question_reviews : "cờ rà soát [GĐ7]"
    users ||--o{ chat_conversations : "trợ lý AI [GĐ7]"
    chat_conversations ||--o{ chat_messages : has
    users ||--o{ ai_reports : "nhận xét AI [GĐ7]"

    users ||--o{ course_drafts : "soạn nháp"
    courses ||--o{ course_drafts : "bài đang sửa"
    incidents ||--o{ incident_reports : "gom báo lỗi"
    users ||--o{ incident_reports : "mỗi người một dòng"
    users ||--o{ notifications : nhận
    users ||--o{ conversations : "nhắn với admin"
    conversations ||--o{ messages : gồm
    incidents ||--o{ conversations : "chat từng người báo"
    courses ||--o{ conversations : "duyệt đăng, duyệt xóa"
    users ||--o{ push_subscriptions : "thiết bị nhận thông báo đẩy"
    users ||--o| link_codes : "mã liên kết Google, Facebook"

    users {
        uuid id PK
        string email UK
        string password_hash "null: tài khoản chỉ đăng nhập bằng Google"
        string google_id UK "sub của Google, gắn khi đăng nhập Google lần đầu"
        string facebook_id UK
        string avatar "sea:1-12 hoặc file:tên ảnh"
        boolean avatar_custom "người dùng tự đổi, Google không ghi đè"
        enum[] muted_notifications
        string full_name
        enum role "STUDENT | INSTRUCTOR | ADMIN"
        enum status "PENDING | ACTIVE | DISABLED"
        timestamptz last_active_at "lần cấp phiên gần nhất (đăng ký của học viên, đăng nhập, làm mới), null nếu chưa"
        timestamptz created_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id "chuỗi xoay vòng, thu hồi cả chuỗi khi token cũ bị dùng lại"
        string token_hash UK "sha256, không lưu token gốc"
        timestamptz expires_at
        timestamptz revoked_at
    }
    courses {
        uuid id PK
        uuid instructor_id FK
        string slug UK "sinh từ tiêu đề, không đổi khi đổi tên"
        string title
        text description
        string thumbnail_url
        bool published "đang hiện với học viên"
        int price "VND, 0 là miễn phí"
        timestamptz delete_requested_at "giảng viên xin xóa, chờ admin duyệt"
        timestamptz locked_at "admin khóa vì vi phạm"
        string lock_reason
        enum review_status "DRAFT | PENDING | APPROVED | REJECTED"
        string reject_reason
        uuid revision_of_id FK "có giá trị: bản sửa ẩn của khóa này"
        timestamptz deleted_at "xóa mềm"
    }
    orders {
        uuid id PK
        int order_code UK "vnp_TxnRef gửi VNPay, 7 chữ số"
        uuid user_id FK
        uuid course_id FK
        int amount "chốt theo giá lúc tạo đơn"
        enum status "PENDING | PAID"
        string reference "vnp_TransactionNo của VNPay"
        timestamptz expires_at "15 phút sau khi tạo"
        timestamptz paid_at
        timestamptz created_at
    }
    learning_paths {
        uuid id PK
        uuid created_by_id FK "giảng viên/admin tạo"
        string slug UK
        string title
        text description
        bool published "cần ít nhất một khóa đã công bố"
    }
    learning_path_courses {
        uuid path_id PK "PK ghép với course_id"
        uuid course_id PK
        int position
    }
    chapters {
        uuid id PK
        uuid course_id FK
        string title
        int position
        uuid source_id "trong bản sửa: chương gốc"
    }
    lessons {
        uuid id PK
        uuid chapter_id FK
        enum type "VIDEO | READING"
        string title
        string video_url "YouTube hoặc mp4, bắt buộc với VIDEO"
        text content "markdown"
        text important_note "hiện nổi bật ở đầu bài"
        int duration_sec
        int position
        uuid source_id "trong bản sửa: bài gốc"
    }
    attachments {
        uuid id PK
        uuid lesson_id FK
        string file_name "tên gốc, giữ tiếng Việt"
        string storage_key "tên ngẫu nhiên trên đĩa, bản sửa dùng chung với khóa gốc"
        string mime_type
        int size
    }
    enrollments {
        uuid id PK
        uuid user_id FK
        uuid course_id FK
        uuid last_lesson_id FK "học tiếp từ chỗ dừng"
        timestamptz enrolled_at
        timestamptz updated_at "sắp xếp Khóa học của tôi"
        timestamptz completed_at "lần đầu nộp bài test cuối khóa"
    }
    lesson_progress {
        uuid enrollment_id PK "PK ghép với lesson_id"
        uuid lesson_id PK
        int position_sec "vị trí video gần nhất"
        timestamptz completed_at "null = chưa hoàn thành"
        timestamptz updated_at
    }
    chapter_progress {
        uuid enrollment_id PK "PK ghép với chapter_id"
        uuid chapter_id PK
        timestamptz completed_at "có bản ghi = học xong mọi bài và đúng 10/10 bài kiểm tra chương"
    }
    chapter_questions {
        uuid chapter_id PK "PK ghép với question_id"
        uuid question_id PK
        int position
    }
    topics {
        uuid id PK
        uuid course_id FK
        string name "duy nhất trong một khóa"
    }
    questions {
        uuid id PK
        uuid course_id FK
        uuid topic_id FK "không xóa được chủ đề còn câu hỏi"
        uuid lesson_id FK "bài học liên quan, dùng cho AI giải thích"
        enum type "SINGLE | MULTIPLE | TRUE_FALSE"
        enum difficulty "EASY | MEDIUM | HARD"
        text content
        text explanation
        enum source "MANUAL | IMPORT | AI"
        enum status "DRAFT (AI chờ duyệt) | ACTIVE | ARCHIVED"
        uuid created_by_id FK
    }
    question_options {
        uuid id PK
        uuid question_id FK
        text content
        bool is_correct "không bao giờ gửi xuống client khi thi"
        int position
    }
    practice_attempts {
        uuid id PK
        uuid user_id FK
        uuid course_id FK
        uuid blueprint_id FK "chỉ có với thi thử"
        uuid chapter_id FK "chỉ có với kiểm tra chương"
        enum mode "TOPIC | MOCK | WEAKNESS | PERSONAL | ADAPTIVE | CHAPTER_CHECK | FINAL_TEST"
        string title
        timestamptz started_at
        timestamptz deadline_at "server giữ giờ thi thử"
        timestamptz submitted_at "null = đang làm"
        int total_count
        int correct_count
        float score "thang 10"
    }
    practice_answers {
        uuid attempt_id PK "PK ghép với question_id"
        uuid question_id PK
        int position
        uuid[] option_order "thứ tự phương án đã xáo"
        uuid[] selected_option_ids
        bool is_correct "null = chưa chấm"
        timestamptz answered_at
    }
    exam_blueprints {
        uuid id PK
        uuid course_id FK
        string title
        int duration_sec
        bool published "chỉ công bố khi kho đủ câu"
    }
    blueprint_rules {
        uuid blueprint_id PK "PK ghép (blueprint, topic, difficulty)"
        uuid topic_id PK
        enum difficulty PK
        int count
    }
    exams {
        uuid id PK
        uuid course_id FK
        uuid created_by_id FK
        string title
        timestamptz opens_at
        timestamptz closes_at
        int duration_sec
        bool shuffle_options "câu luôn xáo vì mỗi thí sinh một đề"
        enum status "DRAFT | PUBLISHED"
    }
    exam_rules {
        uuid exam_id PK
        uuid topic_id PK
        enum difficulty PK
        int count
    }
    exam_candidates {
        uuid id PK
        uuid exam_id FK
        uuid user_id FK
        enum verdict "VALID | SUSPICIOUS | VIOLATION"
        string verdict_note "ghi chú của giám thị"
    }
    exam_attempts {
        uuid id PK
        uuid candidate_id FK
        timestamptz started_at "server giữ giờ"
        timestamptz deadline_at "min(bắt đầu + thời lượng, giờ đóng) + gia hạn"
        timestamptz submitted_at
        timestamptz graded_at
        uuid active_session_id "một phiên (tab/thiết bị) được ghi bài"
        int session_takeovers "số lần đổi thiết bị, cho giám thị"
        int violation_count "cộng dồn sự kiện nghi vấn"
        timestamptz last_seen_at "lần cuối máy thí sinh liên lạc, để biết online"
        enum status "IN_PROGRESS | SUBMITTED (chờ chấm) | GRADED"
        int total_count
        int correct_count
        float score "chỉ công bố khi kỳ thi đóng"
    }
    attempt_questions {
        uuid attempt_id PK "PK ghép với position"
        int position PK
        uuid question_id "unique trong một bài"
        jsonb snapshot "câu hỏi + phương án đã xáo + đáp án đúng, đóng băng lúc bắt đầu"
        uuid[] selected_option_ids
        timestamptz saved_at "giờ server nhận"
        timestamptz client_saved_at "lúc thí sinh chọn; bản mới hơn thắng khi đồng bộ"
        bool is_correct
    }
    attempt_events {
        bigint id PK
        uuid attempt_id FK
        enum type "TAB_HIDDEN | WINDOW_BLUR | FULLSCREEN_EXIT/ENTER | COPY | PASTE | CONTEXT_MENU | SESSION_TAKEOVER | RECONNECT"
        timestamptz client_at "có thể gửi bù sau khi mất mạng"
        timestamptz server_at
        string detail
    }
    time_extensions {
        uuid id PK
        uuid attempt_id FK
        uuid granted_by FK
        int extra_sec
        text reason
        timestamptz at
    }
    submissions {
        uuid id PK
        uuid attempt_id FK
        string idempotency_key UK
        timestamptz received_at
    }
    ai_usages {
        uuid id PK
        uuid user_id FK
        enum feature "GENERATE_QUESTIONS | EXPLAIN | ADVICE | CHAT | REVIEW_QUESTIONS | FILL_EXPLANATIONS | SUGGEST_BLUEPRINT | EXAM_SUMMARY | PERSONAL_QUESTIONS | MOCK_CONFIG | MOCK_ANALYSIS"
        string model "[GĐ7] model đã trả lời, vd. gemini-3.8-flash, gemini-3.5-flash-lite"
        enum status "SUCCESS | FALLBACK | FAILED"
        int input_tokens
        int output_tokens
        string error
        timestamptz created_at "đếm lượt trong 24 giờ"
    }
    ai_explanations {
        uuid question_id PK
        text content
        string model
    }
    questions_gd7 {
        uuid owner_id FK "null = ngân hàng chung; có giá trị = câu cá nhân của học viên"
        uuid set_id FK "bộ câu cá nhân"
        enum status "DRAFT | ACTIVE | ARCHIVED | PERSONAL (thêm)"
        text source_excerpt "đoạn tài liệu làm căn cứ cho câu AI sinh"
        text suggested_explanation "giải thích AI đề xuất cho câu thiếu, chờ duyệt"
        uuid proposed_by_id FK "học viên đề xuất câu này cho giảng viên"
        timestamptz reported_at "học viên báo câu cá nhân sai"
        string report_note
    }
    question_sets {
        uuid id PK
        uuid owner_id FK "học viên"
        uuid course_id FK "khóa đã ghi danh"
        uuid lesson_id FK "nguồn là bài học (null nếu tài liệu riêng)"
        string title
        timestamptz created_at
    }
    ai_question_reviews {
        uuid question_id PK
        string_array flags "WRONG_KEY | MULTIPLE_CORRECT | AMBIGUOUS | DOUBLE_NEGATIVE | DUPLICATE"
        text note
        string model
        timestamptz created_at
    }
    practice_attempts_gd7 {
        jsonb spec "đề thi thử AI: yêu cầu gốc + ma trận đã kiểm tra"
        uuid set_id FK "ôn bộ câu cá nhân"
    }
    chat_conversations {
        uuid id PK
        uuid user_id FK
        string title
        timestamptz updated_at
    }
    chat_messages {
        uuid id PK
        uuid conversation_id FK
        enum role "USER | ASSISTANT"
        text content
        jsonb context "trang đang mở lúc hỏi: lessonId / practiceAttemptId"
        timestamptz created_at
    }
    ai_reports {
        uuid id PK
        enum kind "EXAM_SUMMARY | MOCK_ANALYSIS | LESSON_SUMMARY"
        uuid subject_id "exam_id / practice_attempt_id / lesson_id"
        uuid user_id FK "người xem; cache theo (kind, subject_id, user_id, model)"
        text content
        string model
        timestamptz created_at
    }
    course_drafts {
        uuid id PK "trình duyệt sinh; khóa tạo ra dùng lại id này"
        uuid instructor_id FK
        uuid course_id FK "null = khóa chưa tạo"
        string lesson_key "id bài, hoặc new:id chương; UK với course_id"
        jsonb content
        int version "chống hai tab ghi đè nhau"
        uuid editor_id
    }
    incidents {
        uuid id PK
        enum feature "COURSE_CREATE | COURSE_EDIT | DRAFT_SAVE | ATTACHMENT_UPLOAD | LESSON | PRACTICE | EXAM | PAYMENT"
        string error_code "một sự cố chưa khắc phục mỗi cặp feature, error_code"
        enum status "NEW | IN_PROGRESS | RESOLVED"
        timestamptz resolved_at
    }
    incident_reports {
        uuid id PK
        uuid incident_id FK "UK với user_id"
        uuid user_id FK
        uuid draft_id "không khóa ngoại"
        int report_count
    }
    feature_maintenance {
        enum feature PK "có dòng = đang bảo trì"
        string reason
        timestamptz expected_end_at
    }
    notifications {
        uuid id PK
        uuid user_id FK
        enum type "COURSE | INCIDENT | MESSAGE | STREAK | EXAM_RESULT | PROGRESS | CORAL | COURSE_UPDATE"
        string title
        text body
        string link
        timestamptz read_at
    }
    conversations {
        uuid id PK
        uuid user_id FK
        enum kind "PUBLISH_REVIEW | DELETE_REVIEW | BUG | OTHER"
        enum status "OPEN | CLOSED"
        string subject
        uuid course_id FK "UK với kind"
        uuid incident_id FK "UK với user_id"
        int user_unread
        int admin_unread "chung cho mọi admin"
    }
    messages {
        uuid id PK
        uuid conversation_id FK
        uuid sender_id FK "null: hệ thống ghi thay"
        boolean from_admin
        text body
        string image_key "chỉ chủ cuộc trò chuyện và admin xem"
    }
    push_subscriptions {
        uuid id PK
        uuid user_id FK
        string endpoint UK
    }
    link_codes {
        uuid user_id PK "mỗi người một mã đang chờ"
        string account_id "google:id hoặc facebook:id"
        string code_hash
        int attempts "tối đa 5"
        timestamptz sent_at
    }
```
`questions_gd7` và `practice_attempts_gd7` không phải bảng mới: đó là các cột thêm vào `questions` và `practice_attempts` ở GĐ7, vẽ tách ra cho dễ đọc.

## Ghi chú thiết kế
- **Câu hỏi AI sinh** lưu thẳng vào `questions` với `source = AI`, `status = DRAFT`; giảng viên duyệt thì chuyển `ACTIVE`. Chỉ câu ACTIVE được dùng cho ôn tập, thi thử và thi chính thức.
- **Sổ tay câu sai và thống kê năng lực không có bảng riêng**: tính bằng SQL gộp nhóm trên `practice_answers` đã chấm, nên luôn khớp với lịch sử làm bài. Câu "đã khắc phục" là câu có lần làm gần nhất đúng.
- **Đề thi được "đóng băng"** vào `attempt_questions` lúc bắt đầu làm bài: sửa ngân hàng câu hỏi sau đó không ảnh hưởng bài đang thi, và chấm lại được.
- **Server giữ giờ**: client chỉ hiển thị `deadline_at - now`; mọi lần lưu/nộp sau `deadline_at` (cộng một khoảng ân hạn nhỏ cho độ trễ mạng) bị từ chối hoặc tự nộp.
- **Nộp bài idempotent**: `submissions.idempotency_key` là unique, gửi lại cùng key trả về kết quả cũ.
- **Một phiên hoạt động**: `active_session_id` đổi khi đăng nhập ở thiết bị khác, phiên cũ bị từ chối autosave.
- `attempt_events` dùng `bigint` vì đây là bảng ghi nhiều nhất khi load test.
- **Đơn hàng VNPay**: chỉ IPN có chữ ký đúng mới chuyển đơn `PENDING → PAID`, bằng một lệnh cập nhật có điều kiện `status = PENDING` trong cùng giao dịch với ghi danh, nên webhook gửi lặp hoặc gửi cùng lúc chỉ ghi danh một lần. Khóa ngoại của `orders` là `RESTRICT`: đơn là chứng từ tiền, không xóa theo khóa học hay người dùng; khóa đã có đơn (kể cả đơn chờ hết hạn) thì không xóa được, chỉ ẩn.

## Trạng thái tài khoản (xem ADR-008)
- `users.status`: `PENDING` (giảng viên chờ admin duyệt), `ACTIVE`, `DISABLED` (admin ngưng). Học viên đăng ký và giảng viên do admin cấp vào thẳng `ACTIVE`; giảng viên tự đăng ký là `PENDING`. Mặc định cột là `ACTIVE`, nên tài khoản có từ trước migration `20261208150000_account_status` đều `ACTIVE`.
- `users.last_active_at` cập nhật mỗi lần cấp phiên (học viên đăng ký xong, đăng nhập, làm mới phiên). Migration điền giá trị đầu từ phiên gần nhất trong `refresh_tokens`; người chưa có phiên nào thì `null` và trang Người dùng tính từ `created_at`.
- Vai trò (`role`) không đổi sau khi tạo; không có API đổi vai trò.

## Mở rộng AI (GĐ7, xem ADR-006)
- **Câu cá nhân dùng chung bảng `questions`**, phân biệt bằng `owner_id IS NOT NULL` và `status = PERSONAL`. Nhờ vậy bộ câu cá nhân đi qua đúng máy ôn tập/thi thử sẵn có (xáo phương án, chấm, sổ câu sai). Những chỗ đã lọc `status = ACTIVE` (sinh đề thi chính thức, chọn câu ôn và thi thử) tự loại câu cá nhân. Những chỗ chưa lọc phải thêm `owner_id IS NULL`: danh sách ngân hàng của giảng viên (`questions.service.ts`), SQL thống kê năng lực (`stats.service.ts`), đếm câu khi xóa chủ đề. Ràng buộc kiểm tra trong DB: `status = PERSONAL` khi và chỉ khi `owner_id IS NOT NULL`.
- **Xóa chủ đề** khi còn câu cá nhân của học viên: xóa luôn các câu cá nhân đó (chúng không thuộc ngân hàng), chỉ chặn khi còn câu của ngân hàng chung như hiện nay.
- **Đề xuất câu cho giảng viên** chép thành câu mới `owner_id = null`, `status = DRAFT`, `source = AI`, `proposed_by_id = học viên`. Câu gốc vẫn thuộc học viên.
- **Đề thi thử AI** không tạo `exam_blueprints` mới (bảng đó thuộc giảng viên): ma trận đã kiểm tra lưu vào `practice_attempts.spec`, chọn câu bằng đúng thuật toán MOCK.
- **`ai_reports`** gom các bản nhận xét dài (tóm tắt kỳ thi, phân tích sau thi thử, tóm tắt bài học) để không gọi AI lại khi mở lại trang. Cache theo model như `ai_explanations`.
- **Lịch sử chat** chỉ chủ sở hữu đọc được; nếu một người dùng bị xóa khỏi CSDL thì lịch sử xóa theo (cascade). Hệ thống không có chức năng xóa tài khoản: admin chỉ ngưng.
- **Ràng buộc `questions_personal_owner_check`** nằm ở migration riêng (`20261201173900_personal_check`) vì Postgres không cho dùng giá trị enum vừa thêm trong cùng transaction.
- **Khóa AI trong giờ thi** không cần bảng: guard `ExamLockGuard` đếm `exam_attempts` `IN_PROGRESS` và `practice_attempts` MOCK chưa nộp còn trong hạn.
