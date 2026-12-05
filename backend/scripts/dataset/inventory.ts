/**
 * Kiểm kê dữ liệu câu hỏi thô trong scripts/data/raw/ (tải theo README, mục "Dữ liệu"):
 * nguồn × môn → số câu, số câu có đáp án, có ảnh, có LaTeX, có lời giải.
 *
 *   npx ts-node scripts/dataset/inventory.ts > ../docs/dataset/kiem-ke.md
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const RAW = join(__dirname, '..', 'data', 'raw');

export interface Row {
  source: string;
  subject: string;
  total: number;
  answered: number;
  image: number;
  latex: number;
  explained: number;
  /** Câu dùng được ngay: có đáp án, không ảnh, không LaTeX */
  usable: number;
  note?: string;
}

// Công thức kiểu LaTeX: $...$, \frac, \left, ^{...}, \( ... \)
export const LATEX =
  /\$|\\\(|\\\[|\\[a-zA-Z]+\{|\\(frac|sqrt|left|right|times|leq|geq|neq|cdot|alpha|beta|pi|Leftrightarrow|Rightarrow|mathbf|mathbit)\b|\^\{|_\{/;
// Ảnh: thẻ img, markdown ảnh, tên file ảnh
export const IMAGE = /<img|!\[[^\]]*\]\(|\.(png|jpe?g|gif|svg|webp)\b/i;

function jsonl(path: string): Record<string, unknown>[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

function tally(
  source: string,
  subject: string,
  items: { text: string; answered: boolean; image: boolean; explained: boolean }[],
  note?: string,
): Row {
  const latex = (t: string) => LATEX.test(t);
  return {
    source,
    subject,
    total: items.length,
    answered: items.filter((i) => i.answered).length,
    image: items.filter((i) => i.image).length,
    latex: items.filter((i) => latex(i.text)).length,
    explained: items.filter((i) => i.explained).length,
    usable: items.filter((i) => i.answered && !i.image && !latex(i.text)).length,
    note,
  };
}

function vmlu(): Row[] {
  const dir = join(RAW, 'vmlu');
  if (!existsSync(dir)) return [];
  const names = new Map<string, string>();
  for (const m of readFileSync(join(dir, 'README.md'), 'utf8').matchAll(
    /^\|\s*(\d\d)\s*\|\s*([^|]+?)\s*\|/gm,
  )) {
    if (!names.has(m[1])) names.set(m[1], m[2]);
  }
  const rows = ['train', 'valid', 'test'].flatMap((f) =>
    jsonl(join(dir, `${f}.jsonl`)),
  );
  const bySubject = new Map<string, typeof rows>();
  for (const r of rows) {
    const code = String(r.id).slice(0, 2);
    bySubject.set(code, [...(bySubject.get(code) ?? []), r]);
  }
  return [...bySubject]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, list]) =>
      tally(
        'VMLU',
        `${code} ${names.get(code) ?? ''}`.trim(),
        list.map((r) => {
          const text = [r.question, ...(r.choices as string[])].join('\n');
          return {
            text,
            answered: /^[A-F]$/i.test(String(r.answer ?? '').trim()),
            image: IMAGE.test(text),
            explained: false,
          };
        }),
      ),
    );
}

function mmlu(): Row[] {
  const dir = join(RAW, 'mmlu-vlsp');
  if (!existsSync(dir)) return [];
  const rows = ['dev', 'validation', 'test'].flatMap((f) =>
    jsonl(join(dir, `${f}.jsonl`)),
  );
  const bySubject = new Map<string, typeof rows>();
  for (const r of rows) {
    const subject = String(r.id).split('/')[0];
    bySubject.set(subject, [...(bySubject.get(subject) ?? []), r]);
  }
  return [...bySubject]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subject, list]) =>
      tally(
        'MMLU-VI (VLSP 2023)',
        subject,
        list.map((r) => {
          const choices = r.choices as string[];
          const text = [r.question, ...choices].join('\n');
          const a = Number(r.answer);
          return {
            text,
            answered: Number.isInteger(a) && a >= 0 && a < choices.length,
            image: IMAGE.test(text),
            explained: false,
          };
        }),
      ),
    );
}

function vnhsge(): Row[] {
  const dir = join(RAW, 'vnhsge', 'Dataset', 'VNHSGE-V', 'JSON format');
  if (!existsSync(dir)) return [];
  const bySubject = new Map<
    string,
    { exams: number; items: Parameters<typeof tally>[2] }
  >();
  for (const split of ['train', 'test', 'eval']) {
    const splitDir = join(dir, split);
    if (!existsSync(splitDir)) continue;
    for (const subject of readdirSync(splitDir)) {
      const subDir = join(splitDir, subject);
      const entry = bySubject.get(subject) ?? { exams: 0, items: [] };
      for (const file of readdirSync(subDir).filter((f) => f.endsWith('.json'))) {
        const data = JSON.parse(readFileSync(join(subDir, file), 'utf8')) as Record<
          string,
          string
        >[];
        entry.exams++;
        for (const q of data) {
          const text = q.Question ?? '';
          entry.items.push({
            text,
            answered: /^[A-D]$/i.test((q.Choice ?? '').trim()),
            image: !!(q.Image_Question ?? '').trim(),
            explained: !!(q.Explanation ?? '').trim(),
          });
        }
      }
      bySubject.set(subject, entry);
    }
  }
  return [...bySubject]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subject, e]) => tally('VNHSGE', subject, e.items, `${e.exams} đề`));
}

if (require.main === module) {
  const rows = [...vmlu(), ...mmlu(), ...vnhsge()];
  console.log(
    '| Nguồn | Môn | Số câu | Có đáp án | Có ảnh | Có LaTeX | Có lời giải | Dùng được ngay¹ | Ghi chú |',
  );
  console.log('|---|---|---:|---:|---:|---:|---:|---:|---|');
  for (const r of rows) {
    console.log(
      `| ${r.source} | ${r.subject} | ${r.total} | ${r.answered} | ${r.image} | ${r.latex} | ${r.explained} | ${r.usable} | ${r.note ?? ''} |`,
    );
  }
}
