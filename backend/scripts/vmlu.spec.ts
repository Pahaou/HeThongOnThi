import { parseRow } from '../src/questions/excel-import';
import { convertRow, dedupeKey } from './vmlu';

const row = {
  id: '13-0001',
  question: 'Giao thức nào dùng cổng 80?',
  choices: ['A. HTTP', 'B. FTP', 'C. SSH', 'D. SMTP'],
  answer: 'A',
};

describe('convertRow (VMLU → dòng Excel)', () => {
  it('bỏ tiền tố chữ cái, loại "Một đáp án", độ khó trung bình, qua parseRow', () => {
    const r = convertRow(row, 'Mạng máy tính');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cells.slice(0, 8)).toEqual([
      'Mạng máy tính',
      'Một đáp án',
      'Trung bình',
      'Giao thức nào dùng cổng 80?',
      'HTTP',
      'FTP',
      'SSH',
      'SMTP',
    ]);
    expect(r.cells[10]).toBe('A');
    const parsed = parseRow(r.cells);
    expect(parsed.ok && parsed.value.options.filter((o) => o.isCorrect)).toEqual([
      { content: 'HTTP', isCorrect: true },
    ]);
  });

  it('bỏ câu thiếu đáp án, có LaTeX, có ảnh', () => {
    expect(convertRow({ ...row, answer: undefined }, 'X')).toMatchObject({
      ok: false,
      reason: 'Không có đáp án',
    });
    expect(convertRow({ ...row, answer: '' }, 'X')).toMatchObject({ ok: false });
    expect(
      convertRow({ ...row, question: 'Tính $\\frac{1}{2}$' }, 'X'),
    ).toMatchObject({ ok: false, reason: 'Có công thức LaTeX' });
    expect(
      convertRow({ ...row, choices: ['A. <img src="a.png">', 'B. x'] }, 'X'),
    ).toMatchObject({ ok: false, reason: 'Có hình ảnh' });
  });

  it('báo lỗi import khi phương án trùng nhau hoặc đáp án trỏ ô trống', () => {
    expect(
      convertRow({ ...row, choices: ['A. 1', 'B. 1'] }, 'X'),
    ).toMatchObject({ ok: false, reason: 'Không qua kiểm tra import' });
    expect(
      convertRow({ ...row, choices: ['A. 1', 'B. 2'], answer: 'D' }, 'X'),
    ).toMatchObject({ ok: false, reason: 'Không qua kiểm tra import' });
  });

  it('khóa trùng không phụ thuộc hoa thường, dấu câu, thứ tự phương án', () => {
    expect(dedupeKey('Cổng  80 là gì?', ['B', 'A'])).toBe(
      dedupeKey('cổng 80 là gì', ['a', 'b']),
    );
  });
});
