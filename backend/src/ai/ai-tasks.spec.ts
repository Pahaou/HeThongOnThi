import { LESSON_CONTEXT_CHARS, relevantLessonContext } from './ai-tasks';

describe('relevantLessonContext', () => {
  const filler = (n: number) =>
    Array.from(
      { length: n },
      (_, i) => `Đoạn ${i} ${'không liên quan '.repeat(30)}`,
    );

  it('bài ngắn giữ nguyên', () => {
    expect(relevantLessonContext('## A\n\nNội dung ngắn.', 'Mạng')).toBe(
      '## A\n\nNội dung ngắn.',
    );
  });

  it('bài dài: giữ đoạn nói về chủ đề dù nằm cuối, theo thứ tự gốc, trong giới hạn', () => {
    const text = [
      ...filler(30),
      'Hệ điều hành quản lý tiến trình.',
      ...filler(5),
      'Lập lịch là việc của hệ điều hành.',
    ].join('\n\n');
    const out = relevantLessonContext(text, 'Hệ điều hành');
    expect(out.length).toBeLessThanOrEqual(LESSON_CONTEXT_CHARS);
    const first = out.indexOf('quản lý tiến trình');
    expect(first).toBeGreaterThan(-1);
    expect(out.indexOf('Lập lịch')).toBeGreaterThan(first);
  });

  it('so theo từ trọn vẹn: "thành" không được tính là "hành"', () => {
    const decoy = `Thành phố hình thành, điều kiện. ${'x '.repeat(1500)}`;
    const target = `Hành động của máy. ${'y '.repeat(1500)}`;
    const text = [decoy, decoy, decoy, target].join('\n\n');
    expect(relevantLessonContext(text, 'Hành')).toContain('Hành động');
  });

  it('một đoạn dài hơn giới hạn thì cắt bớt chứ không trả rỗng', () => {
    const out = relevantLessonContext('a'.repeat(20_000), 'Mạng');
    expect(out).toHaveLength(LESSON_CONTEXT_CHARS);
  });
});
