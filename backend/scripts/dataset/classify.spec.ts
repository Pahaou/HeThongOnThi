import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AiClient } from '../../src/ai/ai-client';
import { AiUnavailableError } from '../../src/ai/ai-client';
import { classifyCourse, isDegenerate } from './classify';
import type { CleanQuestion } from './clean';
import { RAW } from './sources';

const it5 = (
  n: number,
  f: (i: number) => { chapter: number; difficulty: string },
) => Array.from({ length: n }, (_, i) => f(i));

describe('isDegenerate: phát hiện lô AI lặp mẫu', () => {
  it('lô đồng nhất từ 5 câu trở lên là lặp mẫu', () => {
    expect(
      isDegenerate(it5(5, () => ({ chapter: 0, difficulty: 'MEDIUM' }))),
    ).toBe(true);
  });
  it('lô có khác biệt thì không', () => {
    expect(
      isDegenerate(
        it5(5, (i) => ({ chapter: i === 4 ? 2 : 0, difficulty: 'MEDIUM' })),
      ),
    ).toBe(false);
    expect(
      isDegenerate(
        it5(5, (i) => ({
          chapter: 1,
          difficulty: i === 0 ? 'EASY' : 'MEDIUM',
        })),
      ),
    ).toBe(false);
  });
  it('lô dưới 5 câu đồng nhất thì không', () => {
    expect(
      isDegenerate(it5(4, () => ({ chapter: 1, difficulty: 'EASY' }))),
    ).toBe(false);
  });
});

describe('classifyCourse: chờ và thử lại khi Gemini vượt hạn mức theo phút', () => {
  const slug = '__test-retry-quota__';
  const cacheFile = join(RAW, 'cache', 'classify', `${slug}.json`);
  const quota = () => new AiUnavailableError('AI đang quá tải, thử lại sau');
  const qs: CleanQuestion[] = [1, 2].map((n) => ({
    ref: `q${n}`,
    source: 'test' as CleanQuestion['source'],
    subject: 's',
    content: `Câu ${n}`,
    options: [{ content: 'A', isCorrect: true }],
    explanation: '',
  }));
  const good = {
    json: {
      items: [
        { index: 1, chapter: 1, difficulty: 'EASY', sure: true },
        { index: 2, chapter: 2, difficulty: 'HARD', sure: true },
      ],
    },
    usage: {},
  };
  // Mỗi phần tử của `script` là kết quả một lần gọi: Error thì ném, còn lại thì trả về
  const fake = (script: unknown[]) => {
    const calls = { n: 0 };
    const ai = {
      completeJson: () => {
        const r = script[Math.min(calls.n++, script.length - 1)];
        return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
      },
    } as unknown as AiClient;
    return { ai, calls };
  };
  const run = (ai: AiClient) =>
    classifyCourse(ai, slug, ['C1', 'C2'], qs, () => undefined, 0);
  afterEach(() => rmSync(cacheFile, { force: true }));

  it('429 hai lần rồi thành công: dùng kết quả, ghi cache, gọi đúng 3 lần', async () => {
    const { ai, calls } = fake([quota(), quota(), good]);
    const { map } = await run(ai);
    expect(calls.n).toBe(3);
    expect(map.get('q1')).toEqual({
      chapter: 1,
      difficulty: 'EASY',
      byAi: true,
    });
    expect(JSON.parse(readFileSync(cacheFile, 'utf8')).items.q2.chapter).toBe(
      2,
    );
  });

  it('429 liên tục: sau 6 lần gọi lô vào "Tổng hợp", không cache', async () => {
    const { ai, calls } = fake([quota()]);
    const { map } = await run(ai);
    expect(calls.n).toBe(6);
    expect(map.get('q1')?.byAi).toBe(false);
    expect(JSON.parse(readFileSync(cacheFile, 'utf8')).items).toEqual({});
    expect(existsSync(cacheFile)).toBe(true);
  });

  it('lỗi khác: không thử lại', async () => {
    const { ai, calls } = fake([new Error('JSON hỏng')]);
    const { map } = await run(ai);
    expect(calls.n).toBe(1);
    expect(map.get('q1')?.byAi).toBe(false);
  });
});
