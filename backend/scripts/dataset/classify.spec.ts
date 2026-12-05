import { isDegenerate } from './classify';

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
