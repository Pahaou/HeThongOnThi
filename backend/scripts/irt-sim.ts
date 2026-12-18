/**
 * Mô phỏng học viên ảo làm bài kiểm tra thích ứng (xem docs/specs/kiem-tra-thich-ung.md,
 * mục irt-simulation). Thuần, không DB; CLI ở irt-simulate.ts.
 */
import {
  calibrate,
  estimateTheta,
  LABEL_B,
  MIN_CALIBRATION_RESPONSES,
  nextItem,
  predictScore,
  seededRng,
  shouldStop,
  weakTopics,
  type Item,
  type TopicAnswer,
} from '../src/practice/irt';
import type { Rng } from '../src/practice/grading';

export interface SimItem {
  topic: string;
  difficulty: keyof typeof LABEL_B;
  options: number;
}

/** model: độ khó thật = nhãn; raw: dữ liệu "bẩn", mô hình dùng nhãn; calibrated: như raw nhưng đã hiệu chỉnh */
export type Scenario = 'model' | 'raw' | 'calibrated';

export interface ErrorStats {
  mae: number;
  rmse: number;
  bias: number;
}

export interface SimResult {
  scenario: Scenario;
  students: number;
  adaptive: ErrorStats & {
    coverage: number;
    meanWidth: number;
    meanItems: number;
    weakTopicHit: number;
    /** Mốc so sánh: báo luôn 3 chủ đề nhiều câu nhất, không cần làm bài */
    weakTopicHitBySize: number;
  };
  /** Cách thường: 20 câu ngẫu nhiên, điểm = 10 × đúng / 20 */
  baseline: ErrorStats;
}

const BASELINE_ITEMS = 20;
/** Số câu mỗi học viên ảo làm khi giả lập dữ liệu để hiệu chỉnh */
const CALIBRATION_LOAD = 40;

function normal(rng: Rng): number {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

interface TrueItem extends Item {
  bTrue: number;
  a: number;
  guess: number;
}

interface Student {
  theta: number;
  offset: Map<string, number>;
}

function pTrue(s: Student, q: TrueItem): number {
  const z = q.a * (s.theta + s.offset.get(q.topicId)! - q.bTrue);
  return q.guess + (1 - q.guess) / (1 + Math.exp(-z));
}

function newStudent(rng: Rng, topics: readonly string[]): Student {
  const theta = normal(rng);
  return {
    theta,
    offset: new Map(topics.map((t) => [t, 0.5 * normal(rng)])),
  };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

function errorStats(errors: readonly number[]): ErrorStats {
  const n = errors.length;
  return {
    mae: round3(errors.reduce((s, e) => s + Math.abs(e), 0) / n),
    rmse: round3(Math.sqrt(errors.reduce((s, e) => s + e * e, 0) / n)),
    bias: round3(errors.reduce((s, e) => s + e, 0) / n),
  };
}

/** Mỗi câu có đúng MIN_CALIBRATION_RESPONSES lượt (lần đầu) từ học viên ảo khác nhau, rồi hiệu chỉnh */
function calibrateBank(items: TrueItem[], topics: string[], rng: Rng) {
  const people = Math.ceil(
    (MIN_CALIBRATION_RESPONSES * items.length) / CALIBRATION_LOAD,
  );
  const pop = Array.from({ length: people }, () => newStudent(rng, topics));
  const responses = items.flatMap((q) => {
    const picked = new Set<number>();
    while (picked.size < Math.min(MIN_CALIBRATION_RESPONSES, people)) {
      picked.add(Math.floor(rng() * people));
    }
    return [...picked].map((u) => ({
      userId: String(u),
      itemId: q.id,
      correct: rng() < pTrue(pop[u], q),
    }));
  });
  const priors = new Map(items.map((q) => [q.id, q.b]));
  const fitted = calibrate(responses, priors);
  return items.map((q) => ({ ...q, b: fitted.get(q.id)?.b ?? q.b }));
}

export function simulate(
  bank: readonly SimItem[],
  scenario: Scenario,
  opts: { seed: number; students: number },
): SimResult {
  const rng = seededRng(opts.seed);
  const topics = [...new Set(bank.map((q) => q.topic))];
  const dirty = scenario !== 'model';
  let items: TrueItem[] = bank.map((q, i) => {
    const b = LABEL_B[q.difficulty];
    return {
      id: String(i),
      topicId: q.topic,
      b,
      bTrue: dirty ? b + 0.7 * normal(rng) : b,
      a: dirty ? 0.6 + 1.2 * rng() : 1,
      guess: dirty ? 1 / q.options : 0,
    };
  });
  if (scenario === 'calibrated') items = calibrateBank(items, topics, rng);

  const bankBs = items.map((q) => q.b);
  const largest = new Set(
    [...topics]
      .sort(
        (x, y) =>
          items.filter((q) => q.topicId === y).length -
          items.filter((q) => q.topicId === x).length,
      )
      .slice(0, 3),
  );
  let hitsBySize = 0;
  const topicBs = topics.map((t) => ({
    topicId: t,
    bs: items.filter((q) => q.topicId === t).map((q) => q.b),
  }));

  const errs: number[] = [];
  const baseErrs: number[] = [];
  let covered = 0;
  let width = 0;
  let asked = 0;
  let hits = 0;

  for (let n = 0; n < opts.students; n++) {
    const s = newStudent(rng, topics);
    const truth =
      (10 * items.reduce((sum, q) => sum + pTrue(s, q), 0)) / items.length;
    // Chủ đề yếu nhất thật: mất nhiều điểm nhất trên ngân hàng theo tham số thật
    const lost = topics.map((t) => {
      const ts = items.filter((q) => q.topicId === t);
      return {
        t,
        lost: ts.reduce((sum, q) => sum + 1 - pTrue(s, q), 0) / items.length,
      };
    });
    const weakest = lost.reduce((x, y) => (y.lost > x.lost ? y : x)).t;
    if (largest.has(weakest)) hitsBySize++;

    const answers: TopicAnswer[] = [];
    const askedIds = new Set<string>();
    const askedTopics = new Map<string, number>();
    let est = estimateTheta(answers);
    while (!shouldStop(answers.length, est.se)) {
      const q = nextItem(est.theta, items, askedIds, askedTopics, rng);
      if (!q) break;
      const t = items[Number(q.id)];
      askedIds.add(q.id);
      askedTopics.set(q.topicId, (askedTopics.get(q.topicId) ?? 0) + 1);
      answers.push({
        b: q.b,
        topicId: q.topicId,
        correct: rng() < pTrue(s, t),
      });
      est = estimateTheta(answers);
    }
    const pred = predictScore(est, bankBs);
    errs.push(pred.score - truth);
    if (pred.low <= truth && truth <= pred.high) covered++;
    width += pred.high - pred.low;
    asked += answers.length;
    if (
      weakTopics(est.theta, topicBs, answers).some((w) => w.topicId === weakest)
    )
      hits++;

    // Cách thường: 20 câu ngẫu nhiên không lặp
    const pool = [...items];
    let right = 0;
    for (let k = 0; k < BASELINE_ITEMS && pool.length > 0; k++) {
      const [q] = pool.splice(Math.floor(rng() * pool.length), 1);
      if (rng() < pTrue(s, q)) right++;
    }
    baseErrs.push((10 * right) / BASELINE_ITEMS - truth);
  }

  const n = opts.students;
  return {
    scenario,
    students: n,
    adaptive: {
      ...errorStats(errs),
      coverage: round3(covered / n),
      meanWidth: round3(width / n),
      meanItems: round3(asked / n),
      weakTopicHit: round3(hits / n),
      weakTopicHitBySize: round3(hitsBySize / n),
    },
    baseline: errorStats(baseErrs),
  };
}
