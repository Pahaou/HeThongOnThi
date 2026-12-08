# Kiểm kê nguồn dữ liệu câu hỏi (02/12/2026)

Dữ liệu tải về `backend/scripts/data/raw/` (không commit). Đếm bằng `backend/scripts/dataset/inventory.ts`; chạy lại: `cd backend && npx ts-node scripts/dataset/inventory.ts`.

| Nguồn | Lấy từ | Giấy phép | Ghi chú |
|---|---|---|---|
| VMLU (Zalo AI & JAIST) | bản sao `huggingface.co/datasets/tridm/VMLU` (train/valid/test) + README, LICENSE.txt của `github.com/ZaloAI-Jaist/VMLU` | **MIT** (LICENSE.txt, © 2023 Zalo AI and JAIST) | Tập test 9.833 câu **không có đáp án** (benchmark giấu đáp án); chỉ valid + train có đáp án. Không có lời giải, không có nhãn độ khó |
| MMLU tiếng Việt (VLSP 2023) | `huggingface.co/datasets/vlsp-2023-vllm/mmlu` qua API datasets-server chính thức (dev/validation/test) | **chưa rõ**: thẻ dataset không ghi giấy phép; bản gốc `cais/mmlu` là MIT | Bản dịch từ đề Mỹ; mọi câu đều có đáp án; không có lời giải, không có nhãn độ khó |
| VNHSGE | `github.com/Xdao85/VNHSGE` (thư mục `Dataset/VNHSGE-V`, bản tiếng Việt) | **chưa rõ**: repo không có file LICENSE, README chỉ đề nghị trích dẫn bài báo khi dùng cho nghiên cứu; nội dung là đề thi/đề minh họa của Bộ GD&ĐT và đề luyện | Có **lời giải** gần như mọi câu; phương án A–D nằm trong nội dung câu (tách được 16.862/17.024 câu). Có **đề minh họa của Bộ 2019–2023** cho mọi môn (`MET_*_IE_<năm>`), Toán có đề chính thức 2019–2023 (4 mã đề/năm), Tiếng Anh có đề chính thức 2020–2022 |

¹ **Dùng được ngay** = có đáp án, không cần ảnh, không có LaTeX (frontend chưa hiển thị LaTeX).

Ghi chú về cột LaTeX:
- VNHSGE Tiếng Anh: 1.054/1.071 câu bị tính là LaTeX chỉ vì `\underline{…}` (gạch chân trong câu hỏi phát âm/trọng âm), không phải công thức. Đổi sang ký tự gạch chân Unicode (`u̲niform`) thì dùng được mà không phải sửa frontend → khoảng 2.480 câu.
- VNHSGE Hóa học, Vật lý: phần lớn là chỉ số dưới/trên (`H_{2}O`, `10^{-3}`). Đổi các trường hợp đơn giản sang ký tự Unicode (H₂O, 10⁻³) có thể cứu thêm một phần; chưa đo.
- VNHSGE Toán: 94% câu là công thức thật → gần như không dùng được khi chưa có LaTeX.

## Bảng nguồn × môn

| Nguồn | Môn | Số câu | Có đáp án | Có ảnh | Có LaTeX | Có lời giải | Dùng được ngay¹ | Ghi chú |
|---|---|---:|---:|---:|---:|---:|---:|---|
| VMLU | 01 Elementary Mathematics | 200 | 20 | 0 | 79 | 0 | 9 |  |
| VMLU | 02 Elementary Science | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 03 Middle School Biology | 188 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 04 Middle School Chemistry | 200 | 20 | 0 | 102 | 0 | 5 |  |
| VMLU | 05 Middle School Mathematics | 119 | 11 | 0 | 98 | 0 | 1 |  |
| VMLU | 06 Middle School Physics | 200 | 20 | 0 | 118 | 0 | 16 |  |
| VMLU | 07 High School Biology | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 08 High School Chemistry | 200 | 20 | 0 | 145 | 0 | 8 |  |
| VMLU | 09 High School Mathematics | 163 | 15 | 0 | 137 | 0 | 2 |  |
| VMLU | 10 High School Physics | 200 | 20 | 0 | 110 | 0 | 10 |  |
| VMLU | 11 Applied Informatics | 200 | 20 | 0 | 1 | 0 | 20 |  |
| VMLU | 12 Computer Architecture | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 13 Computer Network | 197 | 18 | 0 | 2 | 0 | 18 |  |
| VMLU | 14 Discrete Mathematics | 182 | 17 | 0 | 106 | 0 | 2 |  |
| VMLU | 15 Electrical Engineering | 194 | 18 | 0 | 72 | 0 | 14 |  |
| VMLU | 16 Introduction to Chemistry | 197 | 18 | 0 | 62 | 0 | 9 |  |
| VMLU | 17 Introduction to Physics | 191 | 18 | 0 | 60 | 0 | 18 |  |
| VMLU | 18 Introduction to Programming | 197 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 19 Metrology Engineer | 155 | 14 | 0 | 11 | 0 | 14 |  |
| VMLU | 20 Operating System | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 21 Statistics and Probability | 192 | 18 | 0 | 76 | 0 | 10 |  |
| VMLU | 22 Middle School Civil Education | 196 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 23 Middle School Geography | 162 | 15 | 0 | 0 | 0 | 15 |  |
| VMLU | 24 High School Civil Education | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 25 High School Geography | 179 | 17 | 0 | 0 | 0 | 17 |  |
| VMLU | 26 Business Administration | 192 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 27 Ho Chi Minh Ideology | 197 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 28 Macroeconomics | 200 | 20 | 0 | 6 | 0 | 19 |  |
| VMLU | 29 Microeconomics | 200 | 20 | 0 | 27 | 0 | 14 |  |
| VMLU | 30 Principles of Marxism and Leninism | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 31 Sociology | 196 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 32 Elementary History | 195 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 33 Middle School History | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 34 Middle School Literature | 192 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 35 High School History | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 36 High School Literature | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 37 Administrative Law | 100 | 10 | 0 | 0 | 0 | 10 |  |
| VMLU | 38 Business Law | 197 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 39 Civil Law | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 40 Criminal Law | 180 | 17 | 0 | 0 | 0 | 17 |  |
| VMLU | 41 Economic Law | 178 | 17 | 0 | 0 | 0 | 17 |  |
| VMLU | 42 Education Law | 183 | 17 | 0 | 0 | 0 | 17 |  |
| VMLU | 43 History of World Civilization | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 44 Idealogical and Moral Cultivation | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 45 Introduction to Laws | 139 | 13 | 0 | 0 | 0 | 13 |  |
| VMLU | 46 Introduction to Vietnam Culture | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 47 Logic | 192 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 48 Revolutionary Policy of the Vietnamese Commununist Part | 200 | 20 | 0 | 0 | 0 | 20 |  |
| VMLU | 49 Vietnamese Language and Literature | 192 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 50 Accountant | 186 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 51 Clinical Pharmacology | 200 | 20 | 0 | 9 | 0 | 20 |  |
| VMLU | 52 Environmental Engineering | 189 | 18 | 0 | 20 | 0 | 14 |  |
| VMLU | 53 Internal Basic Medicine | 189 | 18 | 0 | 3 | 0 | 17 |  |
| VMLU | 54 Preschool Pedagogy | 112 | 10 | 0 | 0 | 0 | 10 |  |
| VMLU | 55 Tax Accountant | 192 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 56 Tax Civil Servant | 189 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 57 Civil Servant | 189 | 18 | 0 | 0 | 0 | 18 |  |
| VMLU | 58 Driving License Certificate | 189 | 18 | 0 | 0 | 0 | 18 |  |
| MMLU-VI (VLSP 2023) | abstract_algebra | 116 | 116 | 0 | 1 | 0 | 115 |  |
| MMLU-VI (VLSP 2023) | anatomy | 153 | 153 | 0 | 0 | 0 | 153 |  |
| MMLU-VI (VLSP 2023) | astronomy | 173 | 173 | 0 | 0 | 0 | 173 |  |
| MMLU-VI (VLSP 2023) | business_ethics | 116 | 116 | 0 | 0 | 0 | 116 |  |
| MMLU-VI (VLSP 2023) | clinical_knowledge | 299 | 299 | 0 | 0 | 0 | 299 |  |
| MMLU-VI (VLSP 2023) | college_biology | 164 | 164 | 0 | 0 | 0 | 164 |  |
| MMLU-VI (VLSP 2023) | college_chemistry | 113 | 113 | 0 | 0 | 0 | 113 |  |
| MMLU-VI (VLSP 2023) | college_computer_science | 116 | 116 | 0 | 1 | 0 | 115 |  |
| MMLU-VI (VLSP 2023) | college_mathematics | 116 | 116 | 0 | 2 | 0 | 114 |  |
| MMLU-VI (VLSP 2023) | college_medicine | 198 | 198 | 0 | 1 | 0 | 197 |  |
| MMLU-VI (VLSP 2023) | college_physics | 118 | 118 | 0 | 0 | 0 | 118 |  |
| MMLU-VI (VLSP 2023) | computer_security | 116 | 116 | 0 | 3 | 0 | 113 |  |
| MMLU-VI (VLSP 2023) | conceptual_physics | 266 | 266 | 0 | 0 | 0 | 266 |  |
| MMLU-VI (VLSP 2023) | econometrics | 131 | 131 | 0 | 12 | 0 | 119 |  |
| MMLU-VI (VLSP 2023) | electrical_engineering | 166 | 166 | 0 | 0 | 0 | 166 |  |
| MMLU-VI (VLSP 2023) | elementary_mathematics | 422 | 422 | 0 | 36 | 0 | 386 |  |
| MMLU-VI (VLSP 2023) | formal_logic | 145 | 145 | 0 | 0 | 0 | 145 |  |
| MMLU-VI (VLSP 2023) | global_facts | 115 | 115 | 0 | 2 | 0 | 113 |  |
| MMLU-VI (VLSP 2023) | high_school_biology | 346 | 346 | 0 | 0 | 0 | 346 |  |
| MMLU-VI (VLSP 2023) | high_school_chemistry | 229 | 229 | 0 | 0 | 0 | 229 |  |
| MMLU-VI (VLSP 2023) | high_school_computer_science | 113 | 113 | 0 | 2 | 0 | 111 |  |
| MMLU-VI (VLSP 2023) | high_school_european_history | 118 | 118 | 0 | 0 | 0 | 118 |  |
| MMLU-VI (VLSP 2023) | high_school_geography | 225 | 225 | 0 | 0 | 0 | 225 |  |
| MMLU-VI (VLSP 2023) | high_school_government_and_politics | 218 | 218 | 0 | 0 | 0 | 218 |  |
| MMLU-VI (VLSP 2023) | high_school_macroeconomics | 438 | 438 | 0 | 30 | 0 | 408 |  |
| MMLU-VI (VLSP 2023) | high_school_mathematics | 303 | 303 | 0 | 170 | 0 | 133 |  |
| MMLU-VI (VLSP 2023) | high_school_microeconomics | 268 | 268 | 0 | 9 | 0 | 259 |  |
| MMLU-VI (VLSP 2023) | high_school_physics | 172 | 172 | 0 | 0 | 0 | 172 |  |
| MMLU-VI (VLSP 2023) | high_school_psychology | 601 | 601 | 0 | 2 | 0 | 599 |  |
| MMLU-VI (VLSP 2023) | high_school_statistics | 244 | 244 | 0 | 7 | 0 | 237 |  |
| MMLU-VI (VLSP 2023) | high_school_us_history | 157 | 157 | 0 | 2 | 0 | 155 |  |
| MMLU-VI (VLSP 2023) | high_school_world_history | 189 | 189 | 0 | 0 | 0 | 189 |  |
| MMLU-VI (VLSP 2023) | human_aging | 248 | 248 | 0 | 1 | 0 | 247 |  |
| MMLU-VI (VLSP 2023) | human_sexuality | 120 | 120 | 0 | 0 | 0 | 120 |  |
| MMLU-VI (VLSP 2023) | international_law | 139 | 139 | 0 | 0 | 0 | 139 |  |
| MMLU-VI (VLSP 2023) | jurisprudence | 124 | 124 | 0 | 0 | 0 | 124 |  |
| MMLU-VI (VLSP 2023) | logical_fallacies | 185 | 185 | 0 | 0 | 0 | 185 |  |
| MMLU-VI (VLSP 2023) | machine_learning | 128 | 128 | 0 | 9 | 0 | 119 |  |
| MMLU-VI (VLSP 2023) | management | 119 | 119 | 0 | 0 | 0 | 119 |  |
| MMLU-VI (VLSP 2023) | marketing | 264 | 264 | 0 | 0 | 0 | 264 |  |
| MMLU-VI (VLSP 2023) | medical_genetics | 116 | 116 | 0 | 0 | 0 | 116 |  |
| MMLU-VI (VLSP 2023) | miscellaneous | 868 | 868 | 1 | 8 | 0 | 859 |  |
| MMLU-VI (VLSP 2023) | moral_disputes | 364 | 364 | 0 | 0 | 0 | 364 |  |
| MMLU-VI (VLSP 2023) | moral_scenarios | 811 | 811 | 0 | 0 | 0 | 811 |  |
| MMLU-VI (VLSP 2023) | nutrition | 343 | 343 | 0 | 0 | 0 | 343 |  |
| MMLU-VI (VLSP 2023) | philosophy | 348 | 348 | 0 | 0 | 0 | 348 |  |
| MMLU-VI (VLSP 2023) | prehistory | 359 | 359 | 0 | 0 | 0 | 359 |  |
| MMLU-VI (VLSP 2023) | professional_accounting | 318 | 318 | 0 | 112 | 0 | 206 |  |
| MMLU-VI (VLSP 2023) | professional_law | 1247 | 1247 | 0 | 85 | 0 | 1162 |  |
| MMLU-VI (VLSP 2023) | professional_medicine | 289 | 289 | 0 | 0 | 0 | 289 |  |
| MMLU-VI (VLSP 2023) | professional_psychology | 676 | 676 | 0 | 0 | 0 | 676 |  |
| MMLU-VI (VLSP 2023) | public_relations | 125 | 125 | 0 | 0 | 0 | 125 |  |
| MMLU-VI (VLSP 2023) | security_studies | 212 | 212 | 0 | 0 | 0 | 212 |  |
| MMLU-VI (VLSP 2023) | sociology | 224 | 224 | 0 | 0 | 0 | 224 |  |
| MMLU-VI (VLSP 2023) | us_foreign_policy | 116 | 116 | 0 | 0 | 0 | 116 |  |
| MMLU-VI (VLSP 2023) | virology | 188 | 188 | 0 | 0 | 0 | 188 |  |
| MMLU-VI (VLSP 2023) | world_religions | 194 | 194 | 0 | 0 | 0 | 194 |  |
| VNHSGE | Biology | 1990 | 1990 | 135 | 972 | 1990 | 979 | 50 đề |
| VNHSGE | Chemistry | 1987 | 1987 | 4 | 1603 | 1987 | 383 | 50 đề |
| VNHSGE | CivicEducation | 1997 | 1993 | 0 | 1 | 1997 | 1992 | 50 đề |
| VNHSGE | English | 2500 | 2500 | 0 | 1071 | 1359 | 1429 | 50 đề |
| VNHSGE | Geography | 2000 | 1993 | 89 | 0 | 2000 | 1904 | 50 đề |
| VNHSGE | History | 2000 | 1998 | 0 | 0 | 2000 | 1998 | 50 đề |
| VNHSGE | Literature | 30 | 0 | 0 | 0 | 0 | 0 | 5 đề |
| VNHSGE | Mathematics | 2550 | 2550 | 478 | 2398 | 2548 | 116 | 51 đề |
| VNHSGE | Physics | 2000 | 2000 | 20 | 1529 | 2000 | 466 | 50 đề |

## Đề xuất khóa học (yêu cầu ≥ 150 câu có đáp án, dùng được ngay)

### Hướng (a) CNTT
| Khóa đề xuất | Lấy từ | Câu dùng được | Đủ 150? |
|---|---|---:|---|
| Nhập môn khoa học máy tính | MMLU `high_school_computer_science` 111 + `college_computer_science` 115 + VMLU 18 Nhập môn lập trình 18 + VMLU 11 Tin học ứng dụng 20 | 264 | Đủ |
| Hệ thống máy tính, mạng và bảo mật | VMLU 12 Kiến trúc máy tính 20 + 13 Mạng máy tính 18 + 20 Hệ điều hành 20 + MMLU `computer_security` 113 | 171 | Đủ (sát ngưỡng) |
| Học máy | MMLU `machine_learning` 119 | 119 | **Không đủ** |
| Toán rời rạc | VMLU 14: 2 câu (106 câu có LaTeX, tập test không có đáp án) | 2 | **Không đủ** |

Không có nguồn nào cho chủ đề web, nên khóa mẫu "Nhập môn lập trình Web" vẫn chỉ có 13 câu của seed. Phần lớn câu (MMLU) là bản dịch từ đề Mỹ, giấy phép chưa rõ.

### Hướng (b) THPT (VNHSGE)
| Khóa đề xuất | Câu dùng được | Đề thật theo năm | Đủ 150? |
|---|---:|---|---|
| Lịch sử | 1.998 | 5 đề minh họa 2019–2023 | Đủ |
| Giáo dục công dân | 1.992 | 5 đề minh họa 2019–2023 | Đủ |
| Địa lý | 1.904 (bỏ 89 câu cần ảnh/Atlat) | 5 đề minh họa 2019–2023 | Đủ |
| Tiếng Anh | 1.429 (≈2.480 nếu đổi `\underline` sang Unicode) | minh họa 2019–2023 + chính thức 2020–2022 | Đủ |
| Sinh học | 979 | 5 đề minh họa 2019–2023 | Đủ |
| Vật lý | 466 | 5 đề minh họa 2019–2023 | Đủ |
| Hóa học | 383 | 5 đề minh họa 2019–2023 | Đủ |
| Toán | 116 | minh họa + chính thức 2019–2023 | **Không đủ** (94% có LaTeX) |
| Ngữ văn | 0 | | Tự luận, bỏ |

Mọi câu có lời giải sẵn. **Kỳ thi = đúng bộ câu của một đề thật** không biểu diễn được gọn bằng `ExamRule` (luật bốc ngẫu nhiên theo chủ đề × độ khó). Hai cách:
1. Không đổi schema: mỗi đề thật là một chủ đề ẩn riêng, luật "lấy hết câu của chủ đề đó". Chạy được, nhưng thống kê năng lực theo chủ đề sẽ lẫn chủ đề "Đề minh họa 2021".
2. Đổi schema: thêm danh sách câu cố định cho kỳ thi. Theo yêu cầu, phải báo trước khi làm.

## Ước lượng khối lượng phần 1 (S ≈ nửa ngày, M ≈ 1 ngày)
| Việc | Cỡ |
|---|---|
| Bộ chuyển đổi + làm sạch từng nguồn, unit test | M |
| AI phân loại câu vào chương/bài + ước lượng độ khó, báo cáo tỉ lệ (Gemini, theo lô) | M |
| Bài đọc từ Wikipedia API + nguồn CC BY-SA, `videos.json` mẫu rỗng | M |
| Sinh blueprint "Ôn nhanh"/"Thi thử", kỳ thi mở và kỳ thi đã kết thúc có bài mẫu, lộ trình | S |
| `seed-dataset.ts` idempotent + test chạy 2 lần + sinh đề 5 lần | M |
| Chạy trọn luồng bằng hv, README mục "Dữ liệu" | S |
| **Tổng** | **≈ 4,5–5 ngày** |

Thời gian AI phân loại (ước tính từ số đo T31: lô 10–20 câu mất 3–15 giây trên Ollama, nay chỉ còn dùng cho chat theo ADR-007; chưa đo lại trên Gemini): khoảng 300–500 câu/khóa → vài phút mỗi khóa. Hướng (b) lấy đủ 7 môn thì có khoảng 9.000 câu → khoảng 30–60 phút cho một lần build.
