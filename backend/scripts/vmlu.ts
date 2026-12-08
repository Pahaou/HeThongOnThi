import { IMPORT_COLUMNS, OPTION_LETTERS, parseRow } from '../src/questions/excel-import';

/** Một dòng trong file jsonl của VMLU (Zalo AI & JAIST, giấy phép MIT). */
export interface VmluRow {
  id: string;
  question: string;
  choices: string[];
  answer?: string;
}

/** Hai số đầu của id là mã môn. Chỉ lấy các môn Công nghệ thông tin. */
export const VMLU_SUBJECTS: Record<string, string> = {
  '11': 'Tin học ứng dụng',
  '12': 'Kiến trúc máy tính',
  '13': 'Mạng máy tính',
  '14': 'Toán rời rạc',
  '18': 'Nhập môn lập trình',
  '20': 'Hệ điều hành',
};

export type SkipReason =
  | 'Không có đáp án'
  | 'Có công thức LaTeX'
  | 'Có hình ảnh'
  | 'Trùng câu đã lấy'
  | 'Không qua kiểm tra import';

export type ConvertResult =
  | { ok: true; cells: string[]; key: string }
  | { ok: false; reason: SkipReason; detail?: string };

const LATEX = /\$|\\\(|\\\[|\\(frac|sqrt|sum|int|begin|left|right|times|leq|geq|neq|cdot|alpha|beta)\b/;
const IMAGE = /<img|!\[[^\]]*\]\(|\.(png|jpe?g|gif|svg|webp)\b/i;
// "A. ", "B) ", "C." ở đầu phương án
const LETTER_PREFIX = /^\s*[A-F]\s*[.)]\s*/;

/** Khóa so trùng: chữ thường, bỏ dấu câu và khoảng trắng thừa, kèm các phương án đã sắp xếp. */
export function dedupeKey(question: string, choices: string[]): string {
  const norm = (s: string) =>
    s
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  return [norm(question), ...choices.map(norm).sort()].join('|');
}

/**
 * Chuyển một dòng VMLU thành một dòng Excel theo IMPORT_COLUMNS, rồi chạy
 * qua chính parseRow() của tính năng import để chắc chắn import được.
 * VMLU không có độ khó nên mọi câu là "Trung bình".
 */
export function convertRow(row: VmluRow, topicName: string): ConvertResult {
  const answer = (row.answer ?? '').trim().toUpperCase();
  if (!/^[A-F]$/.test(answer)) return { ok: false, reason: 'Không có đáp án' };

  const choices = row.choices.map((c) => c.replace(LETTER_PREFIX, '').trim());
  const text = [row.question, ...choices].join('\n');
  if (LATEX.test(text)) return { ok: false, reason: 'Có công thức LaTeX' };
  if (IMAGE.test(text)) return { ok: false, reason: 'Có hình ảnh' };

  const options = OPTION_LETTERS.map((_, i) => choices[i] ?? '');
  const cells = [
    topicName,
    'Một đáp án',
    'Trung bình',
    row.question.trim(),
    ...options,
    answer,
    `Nguồn: VMLU (Zalo AI & JAIST), câu ${row.id}`,
  ];
  if (cells.length !== IMPORT_COLUMNS.length) {
    throw new Error('Số cột không khớp IMPORT_COLUMNS');
  }
  // Quá 6 phương án thì phần thừa bị cắt: để parseRow quyết định có hợp lệ không
  const parsed = parseRow(cells);
  if (!parsed.ok || choices.length > OPTION_LETTERS.length) {
    return {
      ok: false,
      reason: 'Không qua kiểm tra import',
      detail: parsed.ok ? 'Quá 6 phương án' : parsed.error,
    };
  }
  return { ok: true, cells, key: dedupeKey(row.question, choices) };
}
