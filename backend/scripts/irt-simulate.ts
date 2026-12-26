/**
 * Mô phỏng học viên ảo đo sai số điểm dự đoán của bài kiểm tra thích ứng.
 *
 *   npm run irt:simulate -- --seed 1 --students 1000
 *
 * Ghi ../docs/do-irt/<ngày>-mo-phong.json và in bảng markdown để chép vào docs/do-irt/mo-phong.md.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { simulate, type Scenario, type SimItem } from './irt-sim';

const BANKS = ['hoa-hoc-thpt', 'he-thong-may-tinh-mang-bao-mat'];
const SCENARIOS: Scenario[] = ['model', 'raw', 'calibrated'];

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? Number(process.argv[i + 1]) : fallback;
}

interface DatasetQuestion {
  topic: string;
  difficulty: SimItem['difficulty'];
  options: unknown[];
}

const seed = arg('seed', 1);
const students = arg('students', 1000);
const started = Date.now();
const banks = BANKS.map((slug) => {
  const data = JSON.parse(
    readFileSync(join(__dirname, '../prisma/dataset', `${slug}.json`), 'utf8'),
  ) as { title: string; questions: DatasetQuestion[] };
  const bank: SimItem[] = data.questions.map((q) => ({
    topic: q.topic,
    difficulty: q.difficulty,
    options: q.options.length,
  }));
  const results = SCENARIOS.map((scenario, i) => {
    // Seed khác nhau theo kịch bản để các kịch bản không dùng chung một dãy số
    const r = simulate(bank, scenario, { seed: seed * 10 + i, students });
    console.error(`${slug} / ${scenario}: xong`);
    return r;
  });
  return {
    slug,
    title: data.title,
    questions: bank.length,
    topics: new Set(bank.map((q) => q.topic)).size,
    results,
  };
});

const date = new Date().toISOString().slice(0, 10);
const outDir = join(__dirname, '../../docs/do-irt');
mkdirSync(outDir, { recursive: true });
const file = join(outDir, `${date}-mo-phong.json`);
writeFileSync(
  file,
  JSON.stringify(
    { date, seed, students, seconds: (Date.now() - started) / 1000, banks },
    null,
    2,
  ) + '\n',
);

const NAMES: Record<Scenario, string> = {
  model: 'Đúng mô hình',
  raw: 'Thực tế, chưa hiệu chỉnh',
  calibrated: 'Thực tế, đã hiệu chỉnh',
};
for (const b of banks) {
  console.log(
    `\n### ${b.title} (${b.questions} câu, ${b.topics} chủ đề)\n\n` +
      '| Kịch bản | MAE | RMSE | Độ lệch | Phủ 95% | Độ rộng khoảng | Số câu TB | Trúng chủ đề yếu | Trúng nếu chỉ chọn 3 chủ đề lớn nhất | MAE 20 câu ngẫu nhiên | RMSE 20 câu ngẫu nhiên |\n' +
      '|---|---|---|---|---|---|---|---|---|---|---|',
  );
  for (const r of b.results) {
    const a = r.adaptive;
    console.log(
      `| ${NAMES[r.scenario]} | ${a.mae} | ${a.rmse} | ${a.bias} | ${a.coverage} | ${a.meanWidth} | ${a.meanItems} | ${a.weakTopicHit} | ${a.weakTopicHitBySize} | ${r.baseline.mae} | ${r.baseline.rmse} |`,
    );
  }
}
console.error(`\nĐã ghi ${file}`);
