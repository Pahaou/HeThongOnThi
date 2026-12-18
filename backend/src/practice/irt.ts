/**
 * Kiểm tra thích ứng theo IRT 1PL (Rasch). File thuần: không Prisma, không Nest,
 * không I/O, không LLM. Spec: docs/specs/kiem-tra-thich-ung.md
 */
import type { Rng } from './grading';

/** Độ khó ban đầu theo nhãn, trước khi câu đủ lượt để hiệu chỉnh */
export const LABEL_B = { EASY: -1, MEDIUM: 0, HARD: 1 } as const;

export const MIN_ITEMS = 15;
export const MAX_ITEMS = 20;
/** Từ câu MIN_ITEMS, dừng khi SE của θ đạt mức này (độ tin cậy ~0,8). 0,35 cần >= 29 câu với 1PL nên không bao giờ đạt */
export const STOP_SE = 0.45;
/** Câu cần ít nhất ngần này lần trả lời đầu tiên mới được hiệu chỉnh độ khó */
export const MIN_CALIBRATION_RESPONSES = 30;
/** Hệ số co tỉ lệ đúng theo chủ đề về giá trị mô hình (như thêm 5 câu "ảo") */
const TOPIC_SHRINK = 5;

export interface Item {
  id: string;
  b: number;
  topicId: string;
}

export interface Answer {
  b: number;
  correct: boolean;
}

export interface ThetaEstimate {
  theta: number;
  se: number;
  /** Phân phối hậu nghiệm trên GRID, tổng = 1 */
  posterior: number[];
}

/** Lưới θ từ -4 đến 4, bước 0,05 */
export const GRID = Array.from({ length: 161 }, (_, i) => -4 + i * 0.05);
const PRIOR = GRID.map((t) => Math.exp((-t * t) / 2));

export function prob(theta: number, b: number): number {
  return 1 / (1 + Math.exp(-(theta - b)));
}

/** Thông tin Fisher của câu tại θ (1PL): P(1 - P) */
export function information(theta: number, b: number): number {
  const p = prob(theta, b);
  return p * (1 - p);
}

/** EAP với prior N(0, 1); SE là độ lệch chuẩn hậu nghiệm */
export function estimateTheta(answers: readonly Answer[]): ThetaEstimate {
  // Tính trong không gian log để 20 câu đúng hết không bị tràn số
  const logs = GRID.map((t, i) => {
    let s = Math.log(PRIOR[i]);
    for (const a of answers) {
      const p = prob(t, a.b);
      s += Math.log(a.correct ? p : 1 - p);
    }
    return s;
  });
  const max = Math.max(...logs);
  const raw = logs.map((l) => Math.exp(l - max));
  const total = raw.reduce((s, v) => s + v, 0);
  const posterior = raw.map((v) => v / total);
  const theta = posterior.reduce((s, w, i) => s + w * GRID[i], 0);
  const variance = posterior.reduce(
    (s, w, i) => s + w * (GRID[i] - theta) ** 2,
    0,
  );
  return { theta, se: Math.sqrt(variance), posterior };
}

/**
 * Câu tiếp theo: chưa hỏi, ưu tiên chủ đề chưa hỏi, rồi bốc ngẫu nhiên trong
 * topK câu nhiều thông tin nhất tại θ (để học viên không gặp lại đúng một bộ câu).
 */
export function nextItem(
  theta: number,
  pool: readonly Item[],
  askedIds: ReadonlySet<string>,
  askedTopics: ReadonlyMap<string, number>,
  rng: Rng,
  topK = 5,
): Item | null {
  let candidates = pool.filter((q) => !askedIds.has(q.id));
  const fresh = candidates.filter((q) => !askedTopics.get(q.topicId));
  if (fresh.length > 0) candidates = fresh;
  if (candidates.length === 0) return null;
  // Với 1PL, thông tin lớn nhất khi b gần θ nhất
  const best = [...candidates]
    .sort((x, y) => Math.abs(x.b - theta) - Math.abs(y.b - theta))
    .slice(0, topK);
  return best[Math.floor(rng() * best.length)];
}

export function shouldStop(answered: number, se: number): boolean {
  if (answered >= MAX_ITEMS) return true;
  return answered >= MIN_ITEMS && se <= STOP_SE;
}

export interface ScorePrediction {
  /** Điểm dự đoán trên ngân hàng câu hỏi của khóa, thang 10 */
  score: number;
  low: number;
  high: number;
}

/** Điểm kỳ vọng khi làm toàn bộ ngân hàng, trung bình theo hậu nghiệm; khoảng 95% theo phân vị */
export function predictScore(
  est: ThetaEstimate,
  bankBs: readonly number[],
): ScorePrediction {
  const scoreAt = GRID.map(
    (t) => (10 * bankBs.reduce((s, b) => s + prob(t, b), 0)) / bankBs.length,
  );
  const score = est.posterior.reduce((s, w, i) => s + w * scoreAt[i], 0);
  // scoreAt tăng theo θ nên phân vị của θ cũng là phân vị của điểm
  const quantile = (q: number) => {
    let acc = 0;
    for (let i = 0; i < GRID.length; i++) {
      acc += est.posterior[i];
      if (acc >= q) return scoreAt[i];
    }
    return scoreAt[GRID.length - 1];
  };
  const round = (v: number) => Math.round(v * 10) / 10;
  return {
    score: round(score),
    low: round(Math.min(quantile(0.025), score)),
    high: round(Math.max(quantile(0.975), score)),
  };
}

export interface TopicAnswer extends Answer {
  topicId: string;
}

export interface WeakTopic {
  topicId: string;
  /** Số điểm (thang 10) mất ở chủ đề này trên ngân hàng của khóa */
  pointsLost: number;
}

/**
 * Chủ đề kéo điểm xuống. Tỉ lệ đúng của chủ đề = kỳ vọng của mô hình trên câu của
 * chủ đề, cộng phần lệch thực tế (đúng - kỳ vọng trên các câu đã làm) đã co về 0
 * khi ít dữ liệu. Điểm mất = 10 × tỉ trọng chủ đề × (1 - tỉ lệ đúng).
 */
export function weakTopics(
  theta: number,
  topics: readonly { topicId: string; bs: readonly number[] }[],
  answers: readonly TopicAnswer[],
  limit = 3,
): WeakTopic[] {
  const total = topics.reduce((s, t) => s + t.bs.length, 0);
  return topics
    .map((t) => {
      const expected =
        t.bs.reduce((s, b) => s + prob(theta, b), 0) / t.bs.length;
      const mine = answers.filter((a) => a.topicId === t.topicId);
      const residual = mine.reduce(
        (s, a) => s + (a.correct ? 1 : 0) - prob(theta, a.b),
        0,
      );
      const rate = Math.min(
        1,
        Math.max(0, expected + residual / (mine.length + TOPIC_SHRINK)),
      );
      const lost = (10 * t.bs.length * (1 - rate)) / total;
      return { topicId: t.topicId, pointsLost: Math.round(lost * 10) / 10 };
    })
    .sort((x, y) => y.pointsLost - x.pointsLost)
    .slice(0, limit);
}

export interface CalibrationResponse {
  userId: string;
  itemId: string;
  correct: boolean;
}

/**
 * Hiệu chỉnh độ khó (JMLE có prior): xen kẽ ước lượng θ từng người (EAP) và b từng câu
 * (MAP, prior N(b theo nhãn, 1), Newton). Đầu vào chỉ nên gồm lần trả lời đầu tiên
 * của mỗi (học viên, câu). Trả về các câu có từ MIN_CALIBRATION_RESPONSES lượt.
 */
export function calibrate(
  responses: readonly CalibrationResponse[],
  priors: ReadonlyMap<string, number>,
  rounds = 10,
): Map<string, { b: number; responses: number }> {
  const byItem = new Map<string, CalibrationResponse[]>();
  const byUser = new Map<string, CalibrationResponse[]>();
  for (const r of responses) {
    if (!priors.has(r.itemId)) continue;
    if (!byItem.has(r.itemId)) byItem.set(r.itemId, []);
    if (!byUser.has(r.userId)) byUser.set(r.userId, []);
    byItem.get(r.itemId)!.push(r);
    byUser.get(r.userId)!.push(r);
  }
  const b = new Map(priors);
  const calibrated = [...byItem].filter(
    ([, rs]) => rs.length >= MIN_CALIBRATION_RESPONSES,
  );
  const theta = new Map<string, number>();

  for (let round = 0; round < rounds; round++) {
    for (const [userId, rs] of byUser) {
      const answers = rs.map((r) => ({
        b: b.get(r.itemId)!,
        correct: r.correct,
      }));
      theta.set(userId, estimateTheta(answers).theta);
    }
    for (const [itemId, rs] of calibrated) {
      const prior = priors.get(itemId)!;
      let bi = b.get(itemId)!;
      for (let step = 0; step < 20; step++) {
        let grad = -(bi - prior);
        let hess = -1;
        for (const r of rs) {
          const p = prob(theta.get(r.userId)!, bi);
          grad += p - (r.correct ? 1 : 0);
          hess -= p * (1 - p);
        }
        const delta = grad / hess;
        bi -= delta;
        if (Math.abs(delta) < 1e-4) break;
      }
      b.set(itemId, bi);
    }
  }
  return new Map(
    calibrated.map(([itemId, rs]) => [
      itemId,
      { b: b.get(itemId)!, responses: rs.length },
    ]),
  );
}

/** Số ngẫu nhiên có seed (mulberry32), để mô phỏng và test lặp lại được */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
