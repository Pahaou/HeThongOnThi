import { readyChapters } from './draft-content';
import { DraftLessonDto } from './dto/draft.dto';

const lesson = (over: Partial<DraftLessonDto> = {}): DraftLessonDto => ({
  type: 'READING',
  title: 'Mục',
  videoUrl: '',
  content: '',
  importantNote: '',
  durationSec: 0,
  ...over,
});

describe('readyChapters', () => {
  it('giữ đúng thứ tự chương và mục', () => {
    const out = readyChapters({
      title: 'Khóa',
      chapters: [
        {
          title: 'B',
          lessons: [lesson({ title: '2' }), lesson({ title: '1' })],
        },
        { title: 'A', lessons: [] },
      ],
    });
    expect(out.map((c) => [c.title, c.position])).toEqual([
      ['B', 0],
      ['A', 1],
    ]);
    expect(out[0].lessons.create.map((l) => [l.title, l.position])).toEqual([
      ['2', 0],
      ['1', 1],
    ]);
  });

  it.each([
    [{ title: ' ' }, 'tên khóa học'],
    [{ title: 'K', chapters: [{ title: '', lessons: [] }] }, 'chương 1'],
    [
      {
        title: 'K',
        chapters: [{ title: 'C', lessons: [lesson({ title: '' })] }],
      },
      'mục 1 của chương 1',
    ],
    [
      {
        title: 'K',
        chapters: [
          {
            title: 'C',
            lessons: [lesson({ type: 'VIDEO', videoUrl: 'javascript:1' })],
          },
        ],
      },
      'Link video',
    ],
  ])('từ chối nháp còn thiếu %#', (content, message) => {
    expect(() => readyChapters(content)).toThrow(message);
  });
});
