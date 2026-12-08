import { allocate, type Cell } from './blueprint';

const cell = (topic: string, available: number, difficulty: Cell['difficulty'] = 'MEDIUM'): Cell => ({
  topic,
  difficulty,
  available,
});

describe('allocate: chia ma trận đề', () => {
  it('đủ kho: tổng đúng mục tiêu, mỗi ô ≤ 50% số câu, theo tỉ lệ', () => {
    const cells = [cell('A', 100), cell('B', 40), cell('C', 10), cell('D', 1)];
    const rules = allocate(cells, 40);
    expect(rules.reduce((n, r) => n + r.count, 0)).toBe(40);
    for (const r of rules) {
      const c = cells.find((x) => x.topic === r.topic)!;
      expect(r.count).toBeLessThanOrEqual(Math.floor(c.available / 2));
    }
    // Ô 1 câu (nửa = 0) không vào đề
    expect(rules.find((r) => r.topic === 'D')).toBeUndefined();
    expect(rules.find((r) => r.topic === 'A')!.count).toBeGreaterThan(
      rules.find((r) => r.topic === 'B')!.count,
    );
  });

  it('thiếu kho: lấy hết 50% mỗi ô, tổng nhỏ hơn mục tiêu', () => {
    expect(allocate([cell('A', 10), cell('B', 6)], 40)).toEqual([
      { topic: 'A', difficulty: 'MEDIUM', count: 5 },
      { topic: 'B', difficulty: 'MEDIUM', count: 3 },
    ]);
  });
});
