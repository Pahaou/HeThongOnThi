import {
  calibrate,
  estimateTheta,
  information,
  LABEL_B,
  MAX_ITEMS,
  MIN_ITEMS,
  nextItem,
  predictScore,
  prob,
  seededRng,
  shouldStop,
  weakTopics,
  type Item,
} from './irt';

const item = (id: string, b: number, topicId = 't1'): Item => ({
  id,
  b,
  topicId,
});

describe('irt: mô hình 1PL', () => {
  it('độ khó theo nhãn', () => {
    expect(LABEL_B).toEqual({ EASY: -1, MEDIUM: 0, HARD: 1 });
  });

  it('P(θ = b) = 0,5; θ cao hơn b thì dễ đúng hơn', () => {
    expect(prob(0.7, 0.7)).toBeCloseTo(0.5);
    expect(prob(2, 0)).toBeGreaterThan(0.85);
    expect(prob(-2, 0)).toBeLessThan(0.15);
  });

  it('thông tin lớn nhất khi b = θ', () => {
    expect(information(0, 0)).toBeCloseTo(0.25);
    expect(information(0, 0)).toBeGreaterThan(information(0, 1.5));
  });
});

describe('irt: ước lượng năng lực (EAP)', () => {
  it('chưa trả lời: θ = 0, SE = 1 (prior)', () => {
    const r = estimateTheta([]);
    expect(r.theta).toBeCloseTo(0, 2);
    expect(r.se).toBeCloseTo(1, 1);
  });

  it('đúng thì tăng, sai thì giảm', () => {
    expect(estimateTheta([{ b: 0, correct: true }]).theta).toBeGreaterThan(0);
    expect(estimateTheta([{ b: 0, correct: false }]).theta).toBeLessThan(0);
  });

  it('đúng hết hoặc sai hết vẫn hữu hạn', () => {
    const all = (correct: boolean) =>
      estimateTheta(Array.from({ length: 20 }, () => ({ b: 0, correct })));
    expect(all(true).theta).toBeLessThan(4);
    expect(all(true).theta).toBeGreaterThan(1);
    expect(all(false).theta).toBeGreaterThan(-4);
    expect(all(false).theta).toBeLessThan(-1);
  });

  it('SE giảm dần theo số câu', () => {
    const answers = Array.from({ length: 20 }, (_, i) => ({
      b: 0,
      correct: i % 2 === 0,
    }));
    const se5 = estimateTheta(answers.slice(0, 5)).se;
    const se20 = estimateTheta(answers).se;
    expect(se20).toBeLessThan(se5);
    expect(se20).toBeLessThan(0.5);
  });
});

describe('irt: chọn câu và điều kiện dừng', () => {
  const pool = [
    item('a', -2, 't1'),
    item('b', -1, 't1'),
    item('c', 0, 't1'),
    item('d', 0.1, 't2'),
    item('e', 1.2, 't2'),
    item('f', 2, 't2'),
  ];

  it('chọn câu có b gần θ, không lặp câu đã hỏi', () => {
    const rng = seededRng(1);
    const picked = nextItem(0, pool, new Set(['c']), new Map(), rng, 1);
    expect(picked?.id).toBe('d');
  });

  it('ưu tiên chủ đề chưa hỏi', () => {
    const asked = new Map([['t2', 1]]);
    const picked = nextItem(0.1, pool, new Set(), asked, seededRng(1), 1);
    expect(picked?.topicId).toBe('t1');
  });

  it('bốc trong top k câu nhiều thông tin nhất', () => {
    const seen = new Set<string>();
    const rng = seededRng(7);
    for (let i = 0; i < 50; i++) {
      seen.add(nextItem(0, pool, new Set(), new Map(), rng, 3)!.id);
    }
    expect([...seen].sort()).toEqual(['b', 'c', 'd']);
  });

  it('hết câu thì trả null', () => {
    const all = new Set(pool.map((p) => p.id));
    expect(nextItem(0, pool, all, new Map(), seededRng(1))).toBeNull();
  });

  it('dừng trong khoảng 15–20 câu', () => {
    expect(MIN_ITEMS).toBe(15);
    expect(MAX_ITEMS).toBe(20);
    expect(shouldStop(14, 0.1)).toBe(false);
    expect(shouldStop(15, 0.34)).toBe(true);
    expect(shouldStop(15, 0.5)).toBe(false);
    expect(shouldStop(20, 0.9)).toBe(true);
  });
});

describe('irt: điểm dự đoán và chủ đề yếu', () => {
  const bank = [-1, -1, 0, 0, 1];

  it('điểm trong 0–10, low ≤ điểm ≤ high, năng lực cao thì điểm cao', () => {
    const weak = predictScore(estimateTheta([{ b: 0, correct: false }]), bank);
    const strong = predictScore(
      estimateTheta(
        Array.from({ length: 15 }, () => ({ b: 0.5, correct: true })),
      ),
      bank,
    );
    for (const s of [weak, strong]) {
      expect(s.low).toBeGreaterThanOrEqual(0);
      expect(s.high).toBeLessThanOrEqual(10);
      expect(s.low).toBeLessThanOrEqual(s.score);
      expect(s.score).toBeLessThanOrEqual(s.high);
    }
    expect(strong.score).toBeGreaterThan(weak.score);
  });

  it('nhiều câu hơn thì khoảng hẹp hơn', () => {
    const answers = Array.from({ length: 20 }, (_, i) => ({
      b: 0,
      correct: i % 2 === 0,
    }));
    const few = predictScore(estimateTheta(answers.slice(0, 4)), bank);
    const many = predictScore(estimateTheta(answers), bank);
    expect(many.high - many.low).toBeLessThan(few.high - few.low);
  });

  it('chủ đề sai nhiều mất điểm hơn; ít dữ liệu thì co về mô hình', () => {
    const topics = [
      { topicId: 'tốt', bs: [0, 0, 0, 0] },
      { topicId: 'kém', bs: [0, 0, 0, 0] },
    ];
    const answers = [
      ...Array.from({ length: 6 }, () => ({
        topicId: 'tốt',
        b: 0,
        correct: true,
      })),
      ...Array.from({ length: 6 }, () => ({
        topicId: 'kém',
        b: 0,
        correct: false,
      })),
    ];
    const res = weakTopics(0, topics, answers);
    expect(res[0].topicId).toBe('kém');
    expect(res[0].pointsLost).toBeGreaterThan(res[1].pointsLost);

    // 1 câu sai không kéo tỉ lệ xuống tận 0
    const one = weakTopics(0, topics, [
      { topicId: 'kém', b: 0, correct: false },
    ]);
    const lost = one.find((t) => t.topicId === 'kém')!.pointsLost;
    expect(lost).toBeGreaterThan(2.5);
    expect(lost).toBeLessThan(5);
  });

  it('chỉ trả tối đa 3 chủ đề', () => {
    const topics = ['a', 'b', 'c', 'd'].map((t) => ({ topicId: t, bs: [0] }));
    expect(weakTopics(0, topics, [])).toHaveLength(3);
  });
});

describe('irt: hiệu chỉnh độ khó', () => {
  it('tìm lại b gần đúng; câu dưới 30 lượt giữ nguyên prior', () => {
    const rng = seededRng(42);
    const trueB = [-1.5, -0.5, 0.5, 1.5];
    const responses: { userId: string; itemId: string; correct: boolean }[] =
      [];
    for (let u = 0; u < 500; u++) {
      // θ ~ N(0,1) bằng Box–Muller
      const theta =
        Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
      trueB.forEach((b, i) =>
        responses.push({
          userId: `u${u}`,
          itemId: `i${i}`,
          correct: rng() < prob(theta, b),
        }),
      );
    }
    // câu i4 chỉ có 10 lượt
    for (let u = 0; u < 10; u++) {
      responses.push({ userId: `u${u}`, itemId: 'i4', correct: true });
    }
    const priors = new Map([
      ['i0', -1],
      ['i1', 0],
      ['i2', 0],
      ['i3', 1],
      ['i4', 0],
    ]);
    const out = calibrate(responses, priors);
    trueB.forEach((b, i) =>
      expect(Math.abs(out.get(`i${i}`)!.b - b)).toBeLessThan(0.3),
    );
    expect(out.get('i4')).toBeUndefined();
    expect(out.get('i0')!.responses).toBe(500);
  });
});
