# Hướng dẫn sử dụng HTON

HTON là hệ thống học và ôn thi trực tuyến. Mỗi vai trò có một mục riêng bên dưới. Ảnh chụp từ bản chạy ngày 26/11/2026; ảnh các tính năng AI (dấu ✦) chụp ngày 02/12/2026 với AI chạy trên máy (Ollama `qwen2.5:3b`, nay các tính năng ngoài chat đã thay bằng Gemini, chat có thể vẫn chạy bằng Ollama, xem ADR-007), nên nội dung AI viết trong ảnh có chỗ chưa chính xác. Các ảnh trang chủ, danh mục khóa học, Soạn khóa học, Ngân hàng câu hỏi, Nhập từ Excel, Chi tiết kỳ thi, Màn giám thị và trang Người dùng chụp ngày 08/12/2026 theo giao diện mới; các ảnh AI của giảng viên chưa chụp lại nên menu trong đó vẫn có mục **Kỳ thi**, mục này nay chỉ dành cho học viên.

- [Học viên](#học-viên): học, ôn tập, thi thử, thi chính thức
- [Giảng viên](#giảng-viên): soạn khóa học, ngân hàng câu hỏi, đề thi thử, kỳ thi
- [Giám thị](#giám-thị): theo dõi phòng thi, gia hạn, phân xử
- [Quản trị](#quản-trị): duyệt giảng viên, ngưng tài khoản, ẩn hoặc xóa khóa học

---

## Học viên

### Đăng ký và vào hệ thống
Khách mở trang chủ `/` thấy phần giới thiệu, kèm nút **Đăng ký miễn phí** và **Đăng nhập**. Người đã đăng nhập không thấy trang này: họ được chuyển thẳng tới danh mục khóa học (`/courses`), riêng quản trị tới trang Người dùng. Địa chỉ cũ `/gioi-thieu` chuyển về `/`.

![Trang chủ cho khách](img/trang-chu.png)

Trang **Đăng ký** cho chọn vai trò. **Học viên** đăng ký xong dùng ngay. **Giảng viên** phải chờ quản trị viên duyệt rồi mới đăng nhập được. Vai trò không đổi được. Học viên chưa khai lớp sẽ được hỏi **Bạn đang học lớp mấy?** (lớp 6–12) ngay sau khi vào; bấm *Để sau* thì phiên đó không hỏi lại.

**Đăng nhập bằng Google hoặc Facebook:** lần đầu, hệ thống hỏi vai trò rồi tạo tài khoản. Email đã có tài khoản QuizAce thì nhập mật khẩu cũ, hoặc lấy mã 6 số qua email, để liên kết; dữ liệu học tập giữ nguyên.

Menu tài khoản (bấm vào tên ở góc phải) có **Thông tin cá nhân** (`/account`): sửa họ tên, lớp đang học (học viên) và đổi mật khẩu. Bấm biểu tượng máy ảnh ở góc ảnh đại diện để chọn avatar Vương quốc biển hoặc tải ảnh của bạn lên (JPG, PNG, WEBP, tối đa 5MB) rồi kéo, phóng to để cắt. Đổi mật khẩu xong, mọi thiết bị khác bị đăng xuất, máy đang dùng vẫn giữ phiên. Email dùng để đăng nhập nên không đổi được.

### Thông báo và hộp thư
**Chuông** báo điểm bài thi, hoàn thành chương và khóa học, san hô lên mốc mới, nội dung mới của khóa đang học, tin nhắn từ quản trị viên và lời nhắc giữ chuỗi. Giảng viên nhận kết quả duyệt khóa, sự cố đã khắc phục và tin nhắn. Tắt từng loại hoặc bật thông báo trên điện thoại ở **Thông tin cá nhân**. Trên iPhone phải thêm web vào Màn hình chính trước.

**Hộp thư** (trong menu tài khoản) để nhắn quản trị viên, gửi kèm ảnh được. Trang gặp lỗi hệ thống thì có nút **Báo lỗi cho admin**.

### San hô theo chuỗi
Cạnh ngọn lửa chuỗi ngày học có một cây san hô lớn dần ở các mốc 1, 20, 50, 100, 150, 200, 250 và 300 ngày. Bấm vào cây để xem tất cả các mốc. Mất chuỗi thì cây về hạt giống, mốc cao nhất từng đạt vẫn được lưu.

### Tìm và ghi danh khóa học
Menu **Khóa học** (danh mục ở `/courses`, xem được cả khi chưa đăng nhập) liệt kê các khóa đã xuất bản, chia thành hai mục **Trung học phổ thông** và **Trung học cơ sở** (khóa không thuộc cấp nào nằm ở mục **Khóa học khác** cuối trang). Mở một khóa rồi bấm **Ghi danh miễn phí**. Khóa đã ghi danh nằm ở **Khóa học của tôi**. Menu **Lộ trình** gom nhiều khóa theo thứ tự nên học.

![Danh mục khóa học](img/hv-danh-muc.png)

### Học bài
Bài học có thể là bài đọc, video hoặc tệp đính kèm. Bài đọc tự được đánh dấu hoàn thành khi cuộn tới cuối bài (mở bài ít nhất 10 giây), bài video khi xem gần hết (90%). Cuối bài có khung **Câu hỏi ôn tập** (tối đa 10 câu lấy từ các câu giảng viên gắn với bài đó, biết đúng sai ngay sau mỗi câu); bài chưa có câu gắn thì không hiện khung này. Sau đó bấm **Bài tiếp →**. Tiến độ được lưu theo từng bài.

Học hết các mục của chương thì mở **Kiểm tra chương**: 10 câu giảng viên đã chọn, đúng cả 10 mới hoàn thành chương. Làm lại không giới hạn, vẫn 10 câu đó nhưng đổi thứ tự; bài chưa đạt chỉ cho biết câu nào sai. Hoàn thành mọi chương thì mở **Bài test cuối khóa** ở trang khóa học, nộp bài là hoàn thành khóa, hệ thống giữ điểm cao nhất.

![Bài học](img/hv-bai-hoc.png)

### Ôn tập và thi thử
Trong khóa học, mở **Ôn tập và thi thử**:
- **Ôn tập theo chủ đề:** chọn chủ đề, độ khó, số câu rồi bấm **Bắt đầu ôn tập**. Mỗi câu bấm **Kiểm tra** để xem đúng hay sai ngay. Bấm **Giải thích bằng AI** để xem vì sao.
- **Thi thử:** đề theo ma trận của giảng viên, có giới hạn thời gian. Bấm **Bắt đầu thi**, kết quả có sau khi nộp.
- **Gợi ý ôn theo điểm yếu:** sau khi đã làm bài, hệ thống chọn câu ở các chủ đề còn yếu và câu bạn từng làm sai.

![Ôn tập và thi thử](img/hv-on-tap.png)
![Kết quả ôn tập](img/hv-ket-qua-on-tap.png)

**Năng lực của tôi** cho biết tỉ lệ đúng theo từng chủ đề. **Sổ tay câu sai** liệt kê những câu bạn chưa làm đúng lại.

![Năng lực của tôi](img/hv-nang-luc.png)

### ✦ Trợ lý AI
Nút **Hỏi trợ lý AI** ở góc phải mọi trang (trừ trang làm bài thi), dành cho học viên và giảng viên. Hỏi bất cứ điều gì về bài học, cách ôn thi, tìm tài liệu.
- Đang xem một bài học hoặc kết quả ôn tập thì tích **Hỏi kèm bài học đang xem / các câu đã chấm của lượt này**: AI đọc nội dung đó để trả lời sát hơn.
- **Lịch sử** mở lại các cuộc trò chuyện cũ; **Mới** bắt đầu cuộc mới.
- Khi tra web đang tắt (luôn như vậy, cả khi chat chạy bằng Gemini gói miễn phí lẫn bằng Ollama), dòng dưới tiêu đề ghi "Không tra cứu web".
- Trong giờ thi chính thức hoặc khi đang làm đề thi thử tính giờ, trợ lý và mọi tính năng AI tạm khóa tới khi nộp bài.

![Trợ lý AI hỏi kèm bài học](img/hv-tro-ly-ai.png)

### ✦ Bộ câu của tôi (AI)
Trang ôn tập → **✦ Bộ câu của tôi (AI)**. Chọn chủ đề, độ khó, số câu và tài liệu (một bài học trong khóa hoặc ghi chú bạn tự dán), bấm **Soạn bằng AI**.
- Câu ghi nhãn **AI tạo – chưa kiểm duyệt**: chỉ bạn thấy, không tính vào điểm hay **Năng lực của tôi**.
- **Ôn bộ này** để làm như ôn tập thường; **Báo câu sai** khi thấy câu sai; **Đề xuất cho giảng viên** để gửi một bản chép vào hàng chờ duyệt của giảng viên.

![Bộ câu cá nhân](img/hv-bo-cau-ca-nhan.png)

### ✦ Đề thi thử theo yêu cầu và kế hoạch ôn
Trang ôn tập → **Đề thi thử theo yêu cầu (AI)**: gõ yêu cầu, ví dụ "30 câu, 45 phút, tập trung HTTP và CSS, khó vừa". AI chỉ dựng cấu hình đề; câu lấy từ ngân hàng của giảng viên và điểm do hệ thống chấm. Kho thiếu câu thì hệ thống báo thiếu chủ đề, độ khó nào. Có thể tích thêm câu từ bộ câu cá nhân (đề đó không tính vào điểm thi thử). Nút **Tạo đề theo điểm yếu của tôi** tạo đề 20 câu, 30 phút từ các chủ đề bạn làm yếu nhất, không cần AI.

![Đề thi thử theo yêu cầu](img/hv-de-ai.png)

Nộp đề thi thử xong, bấm **Phân tích bằng AI** để có nhận xét và kế hoạch ôn 7 ngày; mỗi ngày gắn liên kết tới bài học hoặc đề có trong khóa.

![Nhận xét và kế hoạch 7 ngày](img/hv-nhan-xet-thi-thu.png)

### Thi chính thức
1. Menu **Kỳ thi** liệt kê các kỳ thi bạn được xếp làm thí sinh. Trong khung giờ mở đề, bấm **Vào thi**. **Đồng hồ chạy ngay khi vào bài và chỉ được làm một lần.**
2. Nên bấm **Vào toàn màn hình**. Rời trang, chuyển cửa sổ, copy/paste hay chuột phải đều được ghi lại cho giám thị.
3. Bấm số câu ở thanh trên để chuyển câu. Đáp án được lưu tự động. Có thể làm hoàn toàn bằng bàn phím: phím **A–H** (hoặc **1–8**) chọn đáp án của câu đang xem, **←/→** chuyển câu, **M** đánh dấu câu cần xem lại (ô câu có viền vàng). Phím tắt không hoạt động khi đang gõ trong khung chat. Đồng hồ đổi màu khi còn 5 phút.
4. Làm xong bấm **Nộp bài**. Hộp thoại nhắc số câu chưa làm và số câu đã đánh dấu; bấm **Hủy** để quay lại bài làm. Ở chế độ toàn màn hình, phím Esc làm trình duyệt thoát toàn màn hình (bị ghi lại cho giám thị), nên đừng dùng Esc để đóng hộp thoại. Hết giờ mà chưa nộp thì hệ thống tự nộp. Điểm hiện khi kỳ thi đóng.

![Làm bài thi](img/hv-thi.png)

**Khi gặp sự cố trong lúc thi:**
- **Mất mạng:** cứ tiếp tục làm. Đáp án được lưu trên máy và tự gửi khi có mạng lại. **Đừng đóng trang.**
- **Tải lại trang (F5) hoặc trình duyệt bị tắt:** mở lại kỳ thi, bài làm vẫn còn và đồng hồ vẫn chạy theo giờ server. Tải lại trang không bị tính vi phạm.
- **Mở bài thi ở máy hoặc tab khác:** phiên cũ bị khóa, và việc đổi thiết bị được ghi lại như một vi phạm.
- **Mất kết nối lâu:** báo giám thị ngay để được gia hạn (xem mục Giám thị).

![Mất kết nối khi thi](img/hv-mat-mang.png)

---

## Giảng viên

Menu **Soạn khóa học** chứa các khóa của bạn; bạn không thấy hay sửa được khóa của giảng viên khác. Giảng viên vẫn ghi danh và ôn tập khóa của người khác như học viên, nhưng không có menu **Kỳ thi**: thi chính thức chỉ dành cho học viên, nên email giảng viên không thêm được làm thí sinh.

### Tạo khóa học và lưu nháp
Bấm **Tạo khóa học mới**, nhập tên, chương, mục và **Ghi chú quan trọng**. Nội dung tự lưu nháp lên máy chủ khi bạn ngừng gõ; dòng dưới cùng cho biết đã lưu chưa. Máy chủ không lưu được thì nháp giữ tạm trên trình duyệt đang dùng và tự gửi lại, đừng xóa dữ liệu trình duyệt lúc này. Nháp nằm ở đầu trang **Soạn khóa học**, bấm **Soạn tiếp** để mở lại. Bấm **Tạo khóa học** khi đã xong; giá, ảnh bìa và tài liệu đính kèm thêm sau bước này.

Ô nhập sai được báo ngay dưới ô đó. Lỗi hệ thống có nút **Báo lỗi cho admin**: người gửi, thời gian, chức năng và mã lỗi gửi kèm tự động, bạn thêm mô tả và ảnh nếu muốn. Khi lỗi được khắc phục, mục **Thông báo** có nút **Tiếp tục tạo khóa học** để mở lại bản nháp.

### Soạn khóa học
Sửa thông tin chung (trong đó **Cấp học**: THCS, THPT hoặc khóa khác, quyết định khóa nằm ở mục nào trên trang Khóa học), thêm chương và bài học (bài đọc, video, tệp). Dùng **↑ ↓** để đổi thứ tự. **Xem như học viên** để xem trước. **✦ AI soạn nháp** (cạnh tab Nội dung): nhập tiêu đề bài, thêm yêu cầu hoặc tài liệu tham khảo (PDF, .txt, .md) nếu muốn, AI viết nháp nội dung bài vào ô Nội dung; nháp chưa được lưu, đọc và sửa xong mới bấm **Lưu bài học** (mặc định 10 lượt/24 giờ, đổi bằng `AI_LIMIT_DRAFT_LESSON`). Soạn xong bấm **Gửi duyệt**: mỗi chương cần có ít nhất một mục và đúng 10 câu trong khung **Câu kiểm tra chương** (chọn từ Ngân hàng câu hỏi; thiếu thì trang báo rõ chương nào), và không còn mục nào có nhãn *Có nháp chưa lưu*. Khóa chỉ hiện với học viên sau khi quản trị duyệt; trong lúc chờ nội dung tạm khóa, muốn sửa thì **Rút yêu cầu duyệt**. Bị từ chối thì lý do hiện ở đầu trang và trong **Thông báo**, sửa xong gửi lại được.

Khóa đã đăng thì không sửa thẳng: bấm **Sửa khóa học** để mở **bản sửa** rồi gửi duyệt. Học viên vẫn thấy bản cũ đến khi bản sửa được duyệt; tiến độ của các mục còn giữ lại không đổi. Bỏ một mục trong bản sửa chính là yêu cầu xóa mục đó. **Bỏ bản sửa** nếu không cần nữa.

![Soạn khóa học](img/gv-soan-khoa-hoc.png)

### Ngân hàng câu hỏi
Mỗi câu thuộc một chủ đề và có độ khó (Dễ, Trung bình, Khó). Có ba loại câu: Một đáp án, Nhiều đáp án, Đúng/Sai. Có ba cách thêm câu:
- **+ Thêm câu hỏi:** soạn từng câu.
- **Nhập từ Excel:** tải **file mẫu**, điền rồi bấm **Nhập câu hỏi**. Nếu có dòng sai thì không câu nào được nhập. Hệ thống liệt kê các dòng lỗi để bạn sửa rồi nhập lại.
- **✦ Tạo bằng AI:** chọn chủ đề, độ khó, loại câu, số câu và nguồn (bài học trong khóa, tệp .pdf/.txt/.md hoặc nội dung dán vào). AI dùng vài câu đã duyệt cùng chủ đề làm mẫu, tự bỏ câu trùng với ngân hàng, và kèm **đoạn căn cứ** trích từ tài liệu để bạn đối chiếu. Câu do AI tạo ở trạng thái **Chờ duyệt (AI)**. Bạn đọc lại, sửa nếu cần rồi bấm **Duyệt**. Câu chưa duyệt không vào đề. Tệp PDF được gửi thẳng cho Gemini. Dù vậy mọi câu AI sinh đều có thể sai, nên đọc kỹ từng câu trước khi duyệt.

**Xóa và lưu trữ:** câu đã có học viên làm (ôn tập, thi thử hoặc thi chính thức) không xóa được, để giữ lịch sử làm bài. Bấm **Xóa** ở câu đó, hệ thống sẽ hỏi chuyển sang **lưu trữ**: câu không còn vào đề mới. Lọc trạng thái **Lưu trữ** rồi bấm **Dùng lại** để đưa câu trở lại. Nếu kỳ thi đã công bố và chưa đóng đang cần câu đó cho đủ ma trận, hệ thống không cho xóa, lưu trữ hay đổi chủ đề, độ khó, và báo tên kỳ thi; hãy thêm câu cùng nhóm trước.

![Ngân hàng câu hỏi](img/gv-ngan-hang.png)
![Nhập từ Excel](img/gv-nhap-excel.png)
![Tạo câu hỏi bằng AI](img/gv-tao-ai.png)

### ✦ Rà soát và duyệt hàng loạt
- **✦ AI rà soát:** AI đọc tối đa 20 câu chờ duyệt hoặc câu nhập từ Excel và gắn cờ cảnh báo (nghi sai đáp án, nhiều đáp án cùng đúng, câu mơ hồ, phủ định kép, trùng ý) kèm lý do. Đây chỉ là cảnh báo, bạn vẫn quyết định. Số đo cũ trên Ollama (đã gỡ) cho thấy cờ cảnh báo kém tin cậy, gắn cờ cả câu đúng; chưa đo lại trên Gemini.
- Lọc theo **Cảnh báo AI**, tích ô ở các câu chờ duyệt (hoặc **Chọn tất cả trên trang**) rồi bấm **Duyệt N câu** hoặc **Loại**. Câu chưa hợp lệ được giữ lại và liệt kê để sửa trước.
- **✦ AI viết giải thích:** AI đề xuất giải thích cho câu còn thiếu. Đề xuất hiện ngay dưới câu, bấm **Dùng** để chép vào giải thích hoặc **Bỏ**.
- Câu học viên đề xuất từ bộ câu cá nhân có nhãn **Học viên đề xuất** và cũng chờ bạn duyệt.

![Duyệt hàng loạt](img/gv-duyet-hang-loat.png)
![Cảnh báo AI trên câu chờ duyệt](img/gv-canh-bao-ai.png)

Nếu chưa bật AI (không có API key hoặc mất mạng), tạo câu hỏi bằng AI báo không dùng được và bạn soạn tay. Giải thích đáp án và gợi ý ôn cho học viên vẫn chạy bằng phương án dự phòng.

### Đề thi thử
**Soạn khóa học** → mở khóa → **Ngân hàng câu hỏi** → **Đề thi thử** → **+ Tạo đề**: đặt thời gian và ma trận (mỗi chủ đề, mỗi độ khó lấy bao nhiêu câu). Mỗi lượt thi thử bốc câu ngẫu nhiên theo ma trận.

**✦ AI đề xuất ma trận:** nhập mục tiêu (ví dụ "ôn giữa kỳ, nặng phần HTML"), số câu, số phút. AI đọc dàn bài và số câu đang có để đề xuất; hệ thống kiểm tra đề xuất và hiện cột **Kho có**. Ô nào thiếu thì bấm **Sinh bù bằng AI** (AI soạn từ nội dung bài học của khóa, câu vào hàng chờ duyệt). Bấm **Dùng ma trận này** để điền sẵn vào form, sửa rồi lưu.

![AI đề xuất ma trận đề](img/gv-ma-tran-ai.png)

### Kỳ thi chính thức
**Soạn khóa học** → mở khóa → **Kỳ thi** → **+ Tạo kỳ thi** (khóa cần có ít nhất một đề thi thử để lấy ma trận): đặt tên, giờ mở đề, giờ đóng đề, thời gian làm, ma trận đề, có xáo trộn phương án hay không. Thêm thí sinh bằng email (cách nhau bởi dấu phẩy hoặc xuống dòng) rồi công bố kỳ thi.
- Đề của mỗi thí sinh được bốc và cố định lúc thí sinh vào thi. Sửa ngân hàng câu hỏi sau đó không làm đổi bài đang làm.
- Khi đã có thí sinh vào thi, không đổi được thời gian làm và không xóa được kỳ thi.

![Chi tiết kỳ thi](img/gv-chi-tiet-ky-thi.png)

**✦ Tóm tắt kết quả lớp:** khi kỳ thi đã đóng và mọi bài đã chấm, trang chi tiết kỳ thi có nút **Tóm tắt bằng AI**. Hệ thống tự tính phổ điểm, tỉ lệ đúng theo chủ đề và các câu nhiều người sai; AI chỉ diễn giải số liệu đó và gợi ý nội dung nên dạy lại (AI không nhận tên hay email thí sinh). AI lỗi thì vẫn có số liệu kèm nhận xét tự động.

![Tóm tắt kết quả lớp](img/gv-tom-tat-ky-thi.png)

---

## Giám thị

Giảng viên của khóa là giám thị của các kỳ thi trong khóa. Ở trang chi tiết kỳ thi, bấm **Màn giám thị**.

![Màn giám thị](img/gv-giam-thi.png)

- Góc phải hiện **● Đang cập nhật trực tiếp** khi đã kết nối. Mỗi khi thí sinh lưu bài hay có sự kiện, dòng của thí sinh đó tự cập nhật, không cần tải lại trang.
- **Online** nghĩa là máy thí sinh đã liên lạc trong 45 giây gần nhất. Thí sinh **Mất kết nối** được xếp lên đầu bảng.
- Cột **Vi phạm** đếm các sự kiện rời tab, rời cửa sổ, thoát toàn màn hình, copy/paste, chuột phải, mở bài ở thiết bị khác. Mỗi lần rời tab hoặc cửa sổ tính 1. Tải lại trang không tính.

### Gia hạn: làm **trước khi hết giờ**
Khi thí sinh mất kết nối hoặc gặp sự cố, vào trang chi tiết kỳ thi, bấm **Gia hạn** ở dòng thí sinh đó.

> **Quan trọng:** Bài đã nộp thì **không gia hạn được nữa**. Thí sinh còn mạng thì máy tự nộp đúng lúc hết giờ. Thí sinh mất kết nối thì server chờ thêm 60 giây để máy gửi bù, rồi tự nộp trong vòng 30 giây sau đó (tức tối đa khoảng 90 giây sau giờ hết). Thấy thí sinh mất kết nối thì gia hạn ngay, đừng chờ.

### Nhật ký và phân xử
- **Nhật ký** (ở trang chi tiết kỳ thi) liệt kê từng sự kiện kèm thời điểm. Mục "Rời / tải lại trang" không phải vi phạm nhưng cho biết thí sinh đã rời trang thi lúc nào. Sau đó nếu có khoảng thời gian dài không lưu bài thì cần hỏi lại thí sinh.
- Cột **Phân xử** trên màn giám thị có ba mức: **Hợp lệ**, **Nghi vấn**, **Vi phạm**. Chọn mức khác Hợp lệ thì hệ thống hỏi ghi chú lý do. Số vi phạm tự động chỉ là căn cứ, quyết định cuối cùng là của giám thị.

---

## Quản trị

Tài khoản quản trị không học hay soạn bài. Menu chỉ có **Người dùng**, **Quản lý khóa học**, **Quản lý lộ trình**, **Hộp thư & Báo cáo** và **Giao diện**. Tài khoản này có sẵn từ lúc cài (xem `ADMIN_EMAIL` và `ADMIN_PASSWORD`), không đăng ký được và không đổi được vai trò.

### Giao diện: logo, khẩu hiệu, banner
Trang **Giao diện** (`/admin/site`):
- **Logo:** bấm **Tải logo lên** (PNG, JPG, WEBP hoặc GIF, tối đa 5 MB; không nhận SVG). **Dùng logo mặc định** để quay về logo QuizAce.
- **Khẩu hiệu:** chữ hiện cạnh logo ở đầu trang (ẩn trên màn hình hẹp); để trống thì không hiện.
- **Banner:** **Thêm banner** (chọn được nhiều ảnh, tối đa 10), nhập link khi bấm (`/courses` hoặc `https://...`), dùng mũi tên để đổi thứ tự. Banner trượt ở đầu trang chủ và trang Khóa học, tự chuyển sau 5 giây.
- Bấm **Lưu thay đổi** thì mới áp dụng; ảnh cũ bị thay hoặc xóa được dọn khỏi đĩa (`UPLOAD_DIR/site`).
- Máy mới cài: `npx prisma db seed` đặt sẵn logo, khẩu hiệu và 4 banner mẫu (ảnh gốc ở `backend/prisma/seed-assets/site`). Đã chỉnh ở trang này rồi thì seed không ghi đè.

### Cấp tài khoản giảng viên, ngưng và mở lại tài khoản
Trang **Người dùng** (`/admin/users`) liệt kê mọi tài khoản.

- **Cấp tài khoản giảng viên:** ở đầu trang, nhập họ tên, email và mật khẩu (tối thiểu 8 ký tự) rồi bấm **Cấp tài khoản**. Tài khoản dùng được ngay. Hệ thống không gửi email, bạn tự gửi email và mật khẩu cho giảng viên. Cột **Trạng thái** có nút gạt cho học viên và giảng viên (tài khoản quản trị không có nút).

![Trang Người dùng của quản trị](img/admin-nguoi-dung.png)

- **Chờ duyệt:** giảng viên tự đăng ký có nhãn *Chờ duyệt* và nằm đầu danh sách; bật nút gạt để duyệt.
- **Ngưng:** tắt nút gạt, xác nhận. Các phiên đăng nhập của người đó bị thu hồi, nên không làm mới được phiên nữa, và đăng nhập sẽ thấy "Tài khoản đã bị ngưng hoạt động. Hãy liên hệ quản trị viên để mở lại." Dữ liệu học tập và điểm vẫn còn. Tab đang mở vẫn dùng được tối đa 15 phút cho tới khi access token hết hạn, hoặc cho tới khi tải lại trang. Học viên đang làm bài thi chính thức thì chưa ngưng được, hệ thống báo lỗi; thử lại sau khi họ nộp bài.
- **Mở lại:** bật nút gạt, người đó đăng nhập lại bình thường.
- **Đặt lại mật khẩu** (khi người dùng quên): bấm nút ở dòng của học viên hoặc giảng viên, xác nhận. Hệ thống hiện một mật khẩu tạm **đúng một lần**; hãy chép gửi cho họ và nhắc đổi ở **Thông tin cá nhân**. Mật khẩu cũ hết hiệu lực ngay, mọi thiết bị của họ phải đăng nhập lại trong tối đa 15 phút. Tài khoản quản trị không có nút này.
- **Lọc:** ô **Lọc** chọn *Chờ duyệt*, *Đang hoạt động*, *Đã ngưng*, *Không hoạt động trên 1 năm*, *Không hoạt động trên 2 năm* hoặc *Không hoạt động trên 3 năm* (tính từ lần cấp phiên gần nhất: đăng ký, đăng nhập hoặc làm mới; chưa có phiên nào thì tính từ ngày tạo). Cột **Hoạt động cuối** cho biết thời điểm đó.

Không có nút xóa tài khoản và không đổi được vai trò. Muốn người dùng ngừng truy cập thì ngưng tài khoản.

### Khóa học và lộ trình
**Quản lý khóa học** và **Quản lý lộ trình** liệt kê khóa học, lộ trình của mọi giảng viên, kể cả bản nháp. Quản trị có thể:
- **Xem** nội dung (mở khóa để xem bài, mở lộ trình để xem các khóa).
- **Duyệt đăng.** Khóa và bản sửa chờ duyệt xếp đầu danh sách. Bấm **Xem bản chờ duyệt** để đọc, rồi **Duyệt** (bản sửa thì hộp thoại liệt kê những gì đã thêm, sửa, xóa) hoặc **Từ chối** kèm lý do.
- **Ẩn** hoặc **Hiện** khóa đã đăng (lộ trình thì nút là **Ẩn** hoặc **Công bố**). Khóa bị ẩn thì học viên không thấy nữa, kể cả người đã ghi danh. Tiến độ giữ nguyên, công bố lại là học tiếp. Kỳ thi chính thức của khóa vẫn chạy theo lịch.
- **Khóa** khóa học vi phạm, kèm lý do. Khóa bị ẩn cho tới khi quản trị bấm **Mở khóa**; giảng viên vẫn sửa được nội dung qua bản sửa. Mở khóa xong cần bấm **Hiện** lại.
- **Xóa lộ trình.** Khóa học thì chỉ xóa được khi giảng viên đã gửi yêu cầu.
- **Duyệt yêu cầu xóa.** Giảng viên không tự xóa khóa học được, chỉ gửi yêu cầu ở cuối trang soạn khóa. Khóa được xin xóa có nhãn *Chờ duyệt xóa*: bấm **Duyệt xóa** để gỡ khóa khỏi hệ thống (kết quả của học viên vẫn được giữ trong cơ sở dữ liệu), hoặc **Từ chối xóa** kèm lý do để giữ lại. Trong lúc chờ, khóa vẫn hoạt động bình thường.

Quản trị không tạo hay sửa khóa học, lộ trình, câu hỏi, đề thi, kỳ thi; việc đó thuộc giảng viên sở hữu. Giảng viên không tự hiện lại được khóa mà quản trị đã ẩn hoặc khóa.

### Hộp thư & Báo cáo
Trang **Hộp thư & Báo cáo** (`/inbox`) chứa mọi cuộc trò chuyện với giảng viên và học viên. Số cạnh tên mục là số tin chưa đọc; quản trị viên không có chuông. Lọc theo loại, trạng thái, vai trò hoặc tìm theo tên, email. Cuộc trò chuyện về duyệt bài có link xem bài và nút **Duyệt**, **Từ chối**.

### Sự cố và bảo trì
Thẻ **Sự cố** trong **Hộp thư & Báo cáo** gom các báo lỗi cùng chức năng và cùng mã lỗi, sự cố nhiều người bị ảnh hưởng xếp trên. Trả lời riêng từng người trong hộp thư, hoặc gửi một phản hồi cho tất cả người trong sự cố.
1. Bấm **Bắt đầu xử lý**.
2. Cần chặn tạo khóa mới thì nhập lý do, giờ dự kiến xong (mặc định 2 giờ) rồi bấm **Bật bảo trì**. Giảng viên vẫn lưu nháp được, học viên vẫn học và thi bình thường. **Gia hạn / cập nhật** để đổi giờ. Hết giờ dự kiến, mục này ghi **Quá hạn** chứ không tự mở lại.
3. Sửa xong thì bấm **Đã sửa xong, tắt bảo trì**, rồi bấm **Đã khắc phục**. Mọi người đã báo lỗi nhận thông báo.
