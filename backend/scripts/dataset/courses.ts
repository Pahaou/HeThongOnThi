/**
 * Kế hoạch các khóa học của bộ dữ liệu (xem docs/dataset/kiem-ke.md).
 * Mỗi chương là một Topic cùng tên; bài đọc lấy từ bài Wikipedia tiếng Việt
 * ghi ở `wiki` (không tìm thấy thì bỏ bài, không tự viết nội dung).
 */
import type { RawQuestion } from './clean';
import { loadMmlu, loadVmlu, loadVnhsge } from './sources';

export interface ChapterPlan {
  title: string;
  /** Tên bài Wikipedia tiếng Việt, thử lần lượt tới bài đầu tiên tồn tại */
  wiki: string[];
}

export interface CoursePlan {
  slug: string;
  title: string;
  description: string;
  chapters: ChapterPlan[];
  load: () => RawQuestion[];
}

export const PATH = {
  slug: 'on-thi-tong-hop',
  title: 'Ôn thi tổng hợp: CNTT và THPT',
  description:
    'Lộ trình gồm các khóa dựng từ bộ dữ liệu câu hỏi mở (VMLU, MMLU tiếng Việt, VNHSGE) và bài đọc Wikipedia.',
};

export const COURSES: CoursePlan[] = [
  {
    slug: 'toan-thpt',
    title: 'Toán (ôn thi THPT)',
    description: 'Đại số, giải tích, hình học và xác suất theo đề thi THPT từ VNHSGE.',
    chapters: [
      { title: 'Hàm số và ứng dụng đạo hàm', wiki: ['Hàm số'] },
      { title: 'Mũ và logarit', wiki: ['Logarit'] },
      { title: 'Nguyên hàm và tích phân', wiki: ['Tích phân'] },
      { title: 'Số phức', wiki: ['Số phức'] },
      { title: 'Hình học không gian', wiki: ['Hình học không gian'] },
      { title: 'Phương pháp tọa độ trong không gian', wiki: ['Hệ tọa độ Descartes'] },
      { title: 'Xác suất và thống kê', wiki: ['Xác suất'] },
    ],
    load: () => loadVnhsge('Mathematics'),
  },
  {
    slug: 'nhap-mon-khoa-hoc-may-tinh',
    title: 'Nhập môn khoa học máy tính',
    description: 'Thuật toán, cấu trúc dữ liệu, ngôn ngữ lập trình và tin học ứng dụng.',
    chapters: [
      { title: 'Thuật toán', wiki: ['Thuật toán'] },
      { title: 'Cấu trúc dữ liệu', wiki: ['Cấu trúc dữ liệu'] },
      { title: 'Ngôn ngữ lập trình', wiki: ['Ngôn ngữ lập trình'] },
      { title: 'Lập trình hướng đối tượng', wiki: ['Lập trình hướng đối tượng'] },
      { title: 'Độ phức tạp tính toán', wiki: ['Lý thuyết độ phức tạp tính toán', 'Độ phức tạp tính toán'] },
      { title: 'Tin học ứng dụng', wiki: ['Microsoft Office', 'Phần mềm ứng dụng'] },
    ],
    load: () => [
      ...loadMmlu(['high_school_computer_science', 'college_computer_science']),
      ...loadVmlu(['11', '18']),
    ],
  },
  {
    slug: 'he-thong-may-tinh-mang-bao-mat',
    title: 'Hệ thống máy tính, mạng và bảo mật',
    description: 'Kiến trúc máy tính, hệ điều hành, mạng máy tính và an toàn thông tin.',
    chapters: [
      { title: 'Kiến trúc máy tính', wiki: ['Kiến trúc máy tính'] },
      { title: 'Hệ điều hành', wiki: ['Hệ điều hành'] },
      { title: 'Mạng máy tính', wiki: ['Mạng máy tính'] },
      { title: 'Giao thức Internet', wiki: ['Bộ giao thức TCP/IP', 'Giao thức Internet'] },
      { title: 'Bảo mật máy tính', wiki: ['Bảo mật máy tính', 'An ninh mạng'] },
      { title: 'Mật mã học', wiki: ['Mật mã học'] },
    ],
    load: () => [...loadMmlu(['computer_security']), ...loadVmlu(['12', '13', '20'])],
  },
  {
    slug: 'lich-su-thpt',
    title: 'Lịch sử (ôn thi THPT)',
    description: 'Lịch sử Việt Nam và thế giới hiện đại theo chương trình lớp 11–12.',
    chapters: [
      { title: 'Thế giới cận đại đến 1945', wiki: ['Cách mạng Tháng Mười', 'Chiến tranh thế giới thứ nhất'] },
      { title: 'Chiến tranh thế giới và trật tự thế giới mới', wiki: ['Chiến tranh thế giới thứ hai'] },
      { title: 'Quan hệ quốc tế và các nước sau 1945', wiki: ['Chiến tranh Lạnh', 'Liên Hợp Quốc'] },
      { title: 'Việt Nam 1858–1918', wiki: ['Pháp xâm lược Việt Nam', 'Phong trào Cần Vương'] },
      { title: 'Việt Nam 1919–1945', wiki: ['Cách mạng Tháng Tám'] },
      { title: 'Kháng chiến chống Pháp 1945–1954', wiki: ['Chiến tranh Đông Dương'] },
      { title: 'Kháng chiến chống Mỹ 1954–1975', wiki: ['Chiến tranh Việt Nam'] },
      { title: 'Việt Nam từ 1975 và Đổi mới', wiki: ['Đổi Mới'] },
    ],
    load: () => loadVnhsge('History'),
  },
  {
    slug: 'dia-ly-thpt',
    title: 'Địa lý (ôn thi THPT)',
    description: 'Địa lý tự nhiên, dân cư, kinh tế Việt Nam và thế giới.',
    chapters: [
      { title: 'Địa lý tự nhiên Việt Nam', wiki: ['Địa lý Việt Nam'] },
      { title: 'Khí hậu và sông ngòi', wiki: ['Khí hậu Việt Nam'] },
      { title: 'Dân cư và lao động', wiki: ['Nhân khẩu Việt Nam', 'Dân số Việt Nam'] },
      { title: 'Kinh tế Việt Nam', wiki: ['Kinh tế Việt Nam'] },
      { title: 'Nông nghiệp và lâm, thủy sản', wiki: ['Nông nghiệp Việt Nam'] },
      { title: 'Các vùng kinh tế', wiki: ['Vùng kinh tế trọng điểm', 'Các vùng của Việt Nam'] },
      { title: 'Địa lý thế giới', wiki: ['Đông Nam Á'] },
    ],
    load: () => loadVnhsge('Geography'),
  },
  {
    slug: 'giao-duc-cong-dan-thpt',
    title: 'Giáo dục công dân (ôn thi THPT)',
    description: 'Pháp luật, quyền và nghĩa vụ công dân, kinh tế cơ bản.',
    chapters: [
      { title: 'Pháp luật và đời sống', wiki: ['Pháp luật'] },
      { title: 'Thực hiện và vi phạm pháp luật', wiki: ['Vi phạm pháp luật', 'Trách nhiệm pháp lý'] },
      { title: 'Quyền bình đẳng của công dân', wiki: ['Bình đẳng giới', 'Bình đẳng'] },
      { title: 'Quyền tự do và dân chủ', wiki: ['Quyền con người', 'Dân chủ'] },
      { title: 'Hiến pháp và bộ máy nhà nước', wiki: ['Hiến pháp Việt Nam 2013', 'Hiến pháp Việt Nam'] },
      { title: 'Kinh tế và thị trường', wiki: ['Kinh tế thị trường', 'Cạnh tranh (kinh tế)'] },
    ],
    load: () => loadVnhsge('CivicEducation'),
  },
  {
    slug: 'tieng-anh-thpt',
    title: 'Tiếng Anh (ôn thi THPT)',
    description: 'Ngữ âm, ngữ pháp, từ vựng và đọc hiểu theo cấu trúc đề thi tốt nghiệp.',
    chapters: [
      { title: 'Ngữ âm và trọng âm', wiki: ['Âm vị học tiếng Anh', 'Bảng mẫu tự phiên âm quốc tế'] },
      { title: 'Ngữ pháp', wiki: ['Ngữ pháp tiếng Anh'] },
      { title: 'Thì và động từ', wiki: ['Thì (ngữ pháp)', 'Động từ'] },
      { title: 'Từ vựng và cụm từ', wiki: ['Từ vựng', 'Cụm động từ'] },
      { title: 'Đọc hiểu', wiki: ['Đọc hiểu', 'Đọc'] },
      { title: 'Giao tiếp', wiki: ['Giao tiếp'] },
    ],
    load: () => loadVnhsge('English'),
  },
  {
    slug: 'sinh-hoc-thpt',
    title: 'Sinh học (ôn thi THPT)',
    description: 'Di truyền, biến dị, tiến hóa và sinh thái học.',
    chapters: [
      { title: 'Cơ chế di truyền phân tử', wiki: ['DNA', 'Axit deoxyribonucleic'] },
      { title: 'Đột biến', wiki: ['Đột biến'] },
      { title: 'Quy luật di truyền', wiki: ['Di truyền Mendel', 'Di truyền học'] },
      { title: 'Di truyền quần thể và ứng dụng', wiki: ['Di truyền học quần thể', 'Công nghệ gen'] },
      { title: 'Tiến hóa', wiki: ['Tiến hóa'] },
      { title: 'Sinh thái học', wiki: ['Sinh thái học', 'Hệ sinh thái'] },
      { title: 'Sinh học cơ thể', wiki: ['Quang hợp', 'Hô hấp tế bào'] },
    ],
    load: () => loadVnhsge('Biology'),
  },
  {
    slug: 'vat-ly-thpt',
    title: 'Vật lý (ôn thi THPT)',
    description: 'Dao động, sóng, điện xoay chiều, ánh sáng và hạt nhân.',
    chapters: [
      { title: 'Dao động cơ', wiki: ['Dao động điều hòa', 'Con lắc đơn'] },
      { title: 'Sóng cơ và sóng âm', wiki: ['Sóng cơ học', 'Âm thanh'] },
      { title: 'Dòng điện xoay chiều', wiki: ['Điện xoay chiều', 'Dòng điện xoay chiều'] },
      { title: 'Dao động và sóng điện từ', wiki: ['Sóng điện từ', 'Bức xạ điện từ'] },
      { title: 'Sóng ánh sáng', wiki: ['Giao thoa ánh sáng', 'Ánh sáng'] },
      { title: 'Lượng tử ánh sáng', wiki: ['Hiệu ứng quang điện'] },
      { title: 'Hạt nhân nguyên tử', wiki: ['Hạt nhân nguyên tử', 'Phóng xạ'] },
    ],
    load: () => loadVnhsge('Physics'),
  },
  {
    slug: 'hoa-hoc-thpt',
    title: 'Hóa học (ôn thi THPT)',
    description: 'Hóa hữu cơ (este, cacbohiđrat, amin, polime) và hóa vô cơ (kim loại).',
    chapters: [
      { title: 'Este và lipit', wiki: ['Este', 'Lipid'] },
      { title: 'Cacbohiđrat', wiki: ['Cacbohydrat', 'Carbohydrat'] },
      { title: 'Amin, amino axit, protein', wiki: ['Axit amin', 'Amin'] },
      { title: 'Polime', wiki: ['Polyme', 'Polymer'] },
      { title: 'Đại cương kim loại', wiki: ['Kim loại'] },
      { title: 'Kim loại kiềm, kiềm thổ, nhôm', wiki: ['Kim loại kiềm', 'Nhôm'] },
      { title: 'Sắt và kim loại khác', wiki: ['Sắt'] },
    ],
    load: () => loadVnhsge('Chemistry'),
  },
];
