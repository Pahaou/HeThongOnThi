export interface Cell {
  topic: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  /** Số câu đang có trong ngân hàng cho ô này */
  available: number;
}

export interface Rule {
  topic: string;
  difficulty: Cell['difficulty'];
  count: number;
}

/**
 * Chia `target` câu cho các ô chủ đề × độ khó: mỗi ô lấy tối đa 50% số câu của
 * ô (để mỗi lần sinh đề ra bộ câu khác nhau), chia theo tỉ lệ số câu có sẵn.
 * Kho không đủ thì trả tổng nhỏ hơn target.
 */
export function allocate(cells: Cell[], target: number): Rule[] {
  const caps = cells.map((c) => Math.floor(c.available / 2));
  const capTotal = caps.reduce((a, b) => a + b, 0);
  if (capTotal <= target) {
    return cells
      .map((c, i) => ({ topic: c.topic, difficulty: c.difficulty, count: caps[i] }))
      .filter((r) => r.count > 0);
  }
  // Phần nguyên theo tỉ lệ, phần dư chia cho ô có phần lẻ lớn nhất còn chỗ
  const exact = caps.map((cap) => (cap / capTotal) * target);
  const counts = exact.map(Math.floor);
  let left = target - counts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (left === 0) break;
    if (counts[i] < caps[i]) {
      counts[i]++;
      left--;
    }
  }
  return cells
    .map((c, i) => ({ topic: c.topic, difficulty: c.difficulty, count: counts[i] }))
    .filter((r) => r.count > 0);
}
