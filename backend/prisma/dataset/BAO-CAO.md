# Báo cáo build bộ dữ liệu (2026-12-15, AI: gemini-3.5-flash-lite)

Mỗi câu được gán chủ đề theo chương (câu chưa phân loại vào "Tổng hợp"). Đề nguồn lưu danh sách ID câu đã làm sạch để kỳ thi chỉ chứa câu thuộc đúng đề; công thức được giữ ở dạng $...$ để frontend render bằng KaTeX.

## Số câu trước và sau lần sửa

Trước là số câu trong phiên bản Git ngay trước build; sau là số câu trong dữ liệu đã seed thành công trên DB dev ngày 15/12/2026.

| Khóa | Trước | Sau |
|---|---:|---:|
| Toán THPT | mới | 1.925 |
| Nhập môn khoa học máy tính | 265 | 267 |
| Hệ thống máy tính, mạng và bảo mật | 171 | 172 |
| Lịch sử THPT | 1.896 | 1.896 |
| Địa lý THPT | 1.127 | 1.127 |
| Giáo dục công dân THPT | 1.786 | 1.786 |
| Tiếng Anh THPT | 2.438 | 2.453 |
| Sinh học THPT | 1.381 | 1.678 |
| Vật lý THPT | 1.230 | 1.800 |
| Hóa học THPT | 1.350 | 1.890 |
| Tiếng Trung | 65 | 65 |
| Tiếng Anh THCS | 32 | 32 |
| Ngữ văn THCS | 32 | 32 |
| Toán THCS | 32 | 32 |

## Toán (ôn thi THPT) (`toan-thpt`)
- Câu thô 2550, giữ **1925**, bỏ: Cần ảnh 497, Không tách được phương án 73, Không qua luật phương án 9, Trùng 46
- AI phân loại: 1925/1925 câu có kết quả (0 lô bị loại vì lặp mẫu); 1890 câu vào chương, 35 câu vào "Tổng hợp"; 1890 câu gắn bài học
- Bài học: 7 (7 chương); đề ôn: Ôn nhanh: Toán (ôn thi THPT) 15 câu, Thi thử: Toán (ôn thi THPT) 40 câu
- Kỳ thi: 24 (22 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT); Đề thi chính thức 2019, mã 101; Đề thi chính thức 2019, mã 102; Đề thi chính thức 2019, mã 103; Đề thi chính thức 2019, mã 104; Đề thi chính thức 2020, mã 101; Đề thi chính thức 2020, mã 102; Đề thi chính thức 2020, mã 103; Đề thi chính thức 2020, mã 104; Đề thi chính thức 2021, mã 101; Đề thi chính thức 2021, mã 102; Đề thi chính thức 2021, mã 103; Đề thi chính thức 2021, mã 104; Đề thi chính thức 2022, mã 101; Đề thi chính thức 2022, mã 102; Đề thi chính thức 2022, mã 103; Đề thi chính thức 2022, mã 104; Đề thi chính thức 2023, mã 101)

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Hàm số và ứng dụng đạo hàm | 79 | 98 | 78 |
| Mũ và logarit | 181 | 132 | 104 |
| Nguyên hàm và tích phân | 126 | 93 | 49 |
| Số phức | 84 | 48 | 44 |
| Hình học không gian | 158 | 115 | 78 |
| Phương pháp tọa độ trong không gian | 159 | 93 | 68 |
| Xác suất và thống kê | 60 | 33 | 10 |
| Tổng hợp | 32 | 3 | 0 |

## Nhập môn khoa học máy tính (`nhap-mon-khoa-hoc-may-tinh`)
- Câu thô 626, giữ **267**, bỏ: Không có đáp án 359
- AI phân loại: 267/267 câu có kết quả (0 lô bị loại vì lặp mẫu); 261 câu vào chương, 6 câu vào "Tổng hợp"; 261 câu gắn bài học
- Bài học: 6 (6 chương); đề ôn: Ôn nhanh: Nhập môn khoa học máy tính 15 câu, Thi thử: Nhập môn khoa học máy tính 40 câu
- Kỳ thi: 2 (0 đề thật: không)

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Thuật toán | 7 | 25 | 16 |
| Cấu trúc dữ liệu | 2 | 9 | 12 |
| Ngôn ngữ lập trình | 37 | 24 | 8 |
| Lập trình hướng đối tượng | 0 | 4 | 2 |
| Độ phức tạp tính toán | 5 | 11 | 25 |
| Tin học ứng dụng | 27 | 36 | 11 |
| Tổng hợp | 0 | 1 | 5 |

## Hệ thống máy tính, mạng và bảo mật (`he-thong-may-tinh-mang-bao-mat`)
- Câu thô 713, giữ **172**, bỏ: Phương án nhắc chữ cái 2, Không có đáp án 539
- AI phân loại: 172/172 câu có kết quả (0 lô bị loại vì lặp mẫu); 172 câu vào chương, 0 câu vào "Tổng hợp"; 172 câu gắn bài học
- Bài học: 6 (6 chương); đề ôn: Ôn nhanh: Hệ thống máy tính, mạng và bảo mật 15 câu, Thi thử: Hệ thống máy tính, mạng và bảo mật 40 câu
- Kỳ thi: 2 (0 đề thật: không)

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Kiến trúc máy tính | 13 | 9 | 2 |
| Hệ điều hành | 9 | 11 | 3 |
| Mạng máy tính | 8 | 15 | 0 |
| Giao thức Internet | 5 | 6 | 1 |
| Bảo mật máy tính | 32 | 26 | 11 |
| Mật mã học | 8 | 7 | 6 |

## Lịch sử (ôn thi THPT) (`lich-su-thpt`)
- Câu thô 2000, giữ **1896**, bỏ: Không tách được phương án 12, Trùng 88, Không qua luật phương án 2, Không có đáp án 2
- AI phân loại: 1896/1896 câu có kết quả (0 lô bị loại vì lặp mẫu); 1893 câu vào chương, 3 câu vào "Tổng hợp"; 1893 câu gắn bài học
- Bài học: 8 (8 chương); đề ôn: Ôn nhanh: Lịch sử (ôn thi THPT) 15 câu, Thi thử: Lịch sử (ôn thi THPT) 40 câu
- Kỳ thi: 11 (9 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT); Đề thi chính thức 2022, mã 301; Đề thi chính thức 2022, mã 302; Đề thi chính thức 2022, mã 303; Đề thi chính thức 2022, mã 304)

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Thế giới cận đại đến 1945 | 23 | 21 | 4 |
| Chiến tranh thế giới và trật tự thế giới mới | 39 | 48 | 14 |
| Quan hệ quốc tế và các nước sau 1945 | 236 | 279 | 44 |
| Việt Nam 1858–1918 | 39 | 57 | 13 |
| Việt Nam 1919–1945 | 214 | 346 | 95 |
| Kháng chiến chống Pháp 1945–1954 | 69 | 119 | 39 |
| Kháng chiến chống Mỹ 1954–1975 | 48 | 71 | 31 |
| Việt Nam từ 1975 và Đổi mới | 12 | 28 | 4 |
| Tổng hợp | 1 | 0 | 2 |
- Chương "Các vùng kinh tế": không có bài Wikipedia phù hợp, bỏ bài đọc

## Địa lý (ôn thi THPT) (`dia-ly-thpt`)
- Câu thô 2000, giữ **1127**, bỏ: Cần Atlat hoặc biểu đồ 687, Không tách được phương án 20, Cần ảnh 89, Không qua luật phương án 1, Không có đáp án 7, Trùng 69
- AI phân loại: 1127/1127 câu có kết quả (0 lô bị loại vì lặp mẫu); 1125 câu vào chương, 2 câu vào "Tổng hợp"; 858 câu gắn bài học
- Bài học: 6 (7 chương); đề ôn: Ôn nhanh: Địa lý (ôn thi THPT) 15 câu, Thi thử: Địa lý (ôn thi THPT) 40 câu
- Kỳ thi: 10 (8 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT); Đề thi chính thức 2022, mã 301; Đề thi chính thức 2022, mã 302; Đề thi chính thức 2022, mã 303)

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Địa lý tự nhiên Việt Nam | 92 | 102 | 13 |
| Khí hậu và sông ngòi | 45 | 59 | 29 |
| Dân cư và lao động | 46 | 66 | 1 |
| Kinh tế Việt Nam | 80 | 126 | 12 |
| Nông nghiệp và lâm, thủy sản | 52 | 60 | 1 |
| Các vùng kinh tế | 37 | 178 | 52 |
| Địa lý thế giới | 17 | 44 | 13 |
| Tổng hợp | 0 | 1 | 1 |
- Chương "Thực hiện và vi phạm pháp luật": không có bài Wikipedia phù hợp, bỏ bài đọc

## Giáo dục công dân (ôn thi THPT) (`giao-duc-cong-dan-thpt`)
- Câu thô 1997, giữ **1786**, bỏ: Không tách được phương án 11, Không qua luật phương án 7, Không có đáp án 4, Trùng 189
- AI phân loại: 1786/1786 câu có kết quả (0 lô bị loại vì lặp mẫu); 1781 câu vào chương, 5 câu vào "Tổng hợp"; 1446 câu gắn bài học
- Bài học: 5 (6 chương); đề ôn: Ôn nhanh: Giáo dục công dân (ôn thi THPT) 15 câu, Thi thử: Giáo dục công dân (ôn thi THPT) 40 câu
- Kỳ thi: 7 (5 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT))

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Pháp luật và đời sống | 59 | 64 | 5 |
| Thực hiện và vi phạm pháp luật | 103 | 149 | 83 |
| Quyền bình đẳng của công dân | 157 | 162 | 51 |
| Quyền tự do và dân chủ | 266 | 337 | 91 |
| Hiến pháp và bộ máy nhà nước | 6 | 3 | 0 |
| Kinh tế và thị trường | 120 | 121 | 4 |
| Tổng hợp | 3 | 2 | 0 |

## Tiếng Anh (ôn thi THPT) (`tieng-anh-thpt`)
- Câu thô 2500, giữ **2453**, bỏ: Không tách được phương án 34, Trùng 11, Phương án nhắc chữ cái 1, Không qua luật phương án 1
- AI phân loại: 2453/2453 câu có kết quả (0 lô bị loại vì lặp mẫu); 2453 câu vào chương, 0 câu vào "Tổng hợp"; 2453 câu gắn bài học
- Bài học: 6 (6 chương); đề ôn: Ôn nhanh: Tiếng Anh (ôn thi THPT) 15 câu, Thi thử: Tiếng Anh (ôn thi THPT) 40 câu
- Kỳ thi: 13 (11 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT); Đề thi chính thức 2020, mã 401; Đề thi chính thức 2020, mã 402; Đề thi chính thức 2021, mã 401; Đề thi chính thức 2021, mã 402; Đề thi chính thức 2022, mã 401; Đề thi chính thức 2022, mã 402)

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Ngữ âm và trọng âm | 167 | 44 | 0 |
| Ngữ pháp | 74 | 381 | 130 |
| Thì và động từ | 27 | 102 | 16 |
| Từ vựng và cụm từ | 95 | 380 | 80 |
| Đọc hiểu | 55 | 585 | 210 |
| Giao tiếp | 93 | 14 | 0 |

## Sinh học (ôn thi THPT) (`sinh-hoc-thpt`)
- Câu thô 1990, giữ **1678**, bỏ: Không qua luật phương án 127, Cần ảnh 135, Không tách được phương án 9, Trùng 40, Phương án nhắc chữ cái 1
- AI phân loại: 1678/1678 câu có kết quả (0 lô bị loại vì lặp mẫu); 1673 câu vào chương, 5 câu vào "Tổng hợp"; 1673 câu gắn bài học
- Bài học: 7 (7 chương); đề ôn: Ôn nhanh: Sinh học (ôn thi THPT) 15 câu, Thi thử: Sinh học (ôn thi THPT) 40 câu
- Kỳ thi: 7 (5 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT))

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Cơ chế di truyền phân tử | 158 | 69 | 30 |
| Đột biến | 105 | 87 | 68 |
| Quy luật di truyền | 98 | 125 | 192 |
| Di truyền quần thể và ứng dụng | 66 | 91 | 49 |
| Tiến hóa | 100 | 54 | 10 |
| Sinh thái học | 107 | 63 | 7 |
| Sinh học cơ thể | 125 | 63 | 6 |
| Tổng hợp | 3 | 1 | 1 |

## Vật lý (ôn thi THPT) (`vat-ly-thpt`)
- Câu thô 2000, giữ **1800**, bỏ: Cần ảnh 160, Không tách được phương án 6, Trùng 23, Không qua luật phương án 11
- AI phân loại: 1800/1800 câu có kết quả (0 lô bị loại vì lặp mẫu); 1667 câu vào chương, 133 câu vào "Tổng hợp"; 1667 câu gắn bài học
- Bài học: 7 (7 chương); đề ôn: Ôn nhanh: Vật lý (ôn thi THPT) 15 câu, Thi thử: Vật lý (ôn thi THPT) 40 câu
- Kỳ thi: 7 (5 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT))

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Dao động cơ | 246 | 140 | 93 |
| Sóng cơ và sóng âm | 189 | 107 | 104 |
| Dòng điện xoay chiều | 202 | 120 | 93 |
| Dao động và sóng điện từ | 64 | 45 | 7 |
| Sóng ánh sáng | 67 | 39 | 28 |
| Lượng tử ánh sáng | 38 | 26 | 4 |
| Hạt nhân nguyên tử | 34 | 12 | 9 |
| Tổng hợp | 92 | 40 | 1 |

## Hóa học (ôn thi THPT) (`hoa-hoc-thpt`)
- Câu thô 1987, giữ **1890**, bỏ: Cần ảnh 32, Không qua luật phương án 5, Không tách được phương án 12, Trùng 48
- AI phân loại: 1875/1890 câu có kết quả (0 lô bị loại vì lặp mẫu); 1703 câu vào chương, 187 câu vào "Tổng hợp"; 1703 câu gắn bài học
- Bài học: 7 (7 chương); đề ôn: Ôn nhanh: Hóa học (ôn thi THPT) 15 câu, Thi thử: Hóa học (ôn thi THPT) 40 câu
- Kỳ thi: 7 (5 đề thật: Đề minh họa 2019 (Bộ GD&ĐT); Đề minh họa 2020 (Bộ GD&ĐT); Đề minh họa 2021 (Bộ GD&ĐT); Đề minh họa 2022 (Bộ GD&ĐT); Đề minh họa 2023 (Bộ GD&ĐT))

| Chủ đề | Dễ | Trung bình | Khó |
|---|---:|---:|---:|
| Este và lipit | 142 | 119 | 144 |
| Cacbohiđrat | 122 | 85 | 12 |
| Amin, amino axit, protein | 150 | 103 | 63 |
| Polime | 79 | 28 | 2 |
| Đại cương kim loại | 79 | 61 | 27 |
| Kim loại kiềm, kiềm thổ, nhôm | 135 | 88 | 61 |
| Sắt và kim loại khác | 59 | 72 | 72 |
| Tổng hợp | 91 | 51 | 45 |
