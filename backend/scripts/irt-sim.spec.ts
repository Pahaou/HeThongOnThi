import { simulate, type SimItem } from './irt-sim';

const LABELS = ['EASY', 'MEDIUM', 'HARD'] as const;
const bank: SimItem[] = Array.from({ length: 120 }, (_, i) => ({
  topic: `t${i % 4}`,
  difficulty: LABELS[i % 3],
  options: 4,
}));

describe('simulate', () => {
  it('chạy 50 học viên, trả đủ chỉ số và lặp lại được theo seed', () => {
    const a = simulate(bank, 'model', { seed: 3, students: 50 });
    const b = simulate(bank, 'model', { seed: 3, students: 50 });
    expect(a).toEqual(b);
    expect(a.students).toBe(50);
    expect(a.adaptive.meanItems).toBeGreaterThanOrEqual(15);
    expect(a.adaptive.meanItems).toBeLessThanOrEqual(20);
    expect(a.adaptive.mae).toBeGreaterThan(0);
    expect(a.adaptive.mae).toBeLessThan(2);
    expect(a.adaptive.coverage).toBeGreaterThan(0.7);
    expect(a.adaptive.weakTopicHit).toBeGreaterThanOrEqual(0);
    expect(a.adaptive.weakTopicHit).toBeLessThanOrEqual(1);
    expect(a.baseline.mae).toBeGreaterThan(0);
  });

  it('kịch bản đã hiệu chỉnh chạy được (mỗi câu đủ 30 lượt)', () => {
    const r = simulate(bank, 'calibrated', { seed: 3, students: 20 });
    expect(r.adaptive.mae).toBeLessThan(3);
  });
});
