/** Đọc dữ liệu thô trong scripts/data/raw/ thành RawQuestion (chưa làm sạch). */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RawQuestion } from './clean';

export const RAW = join(__dirname, '..', 'data', 'raw');

function jsonl(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) throw new Error(`Chưa tải ${path} (xem README, mục "Dữ liệu")`);
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

/** VMLU, chỉ các môn được chọn (mã 2 số); tập test không có đáp án nên tự bị loại */
export function loadVmlu(subjects: string[]): RawQuestion[] {
  return ['train', 'valid', 'test']
    .flatMap((f) => jsonl(join(RAW, 'vmlu', `${f}.jsonl`)))
    .filter((r) => subjects.includes(String(r.id).slice(0, 2)))
    .map((r) => ({
      ref: `vmlu:${String(r.id)}`,
      source: 'VMLU' as const,
      subject: String(r.id).slice(0, 2),
      question: String(r.question),
      choices: r.choices as string[],
      answer: r.answer as string | undefined,
    }));
}

/** MMLU tiếng Việt (VLSP 2023), theo tên môn ở đầu id */
export function loadMmlu(subjects: string[]): RawQuestion[] {
  return ['dev', 'validation', 'test']
    .flatMap((f) => jsonl(join(RAW, 'mmlu-vlsp', `${f}.jsonl`)))
    .filter((r) => subjects.includes(String(r.id).split('/')[0]))
    .map((r) => ({
      ref: `mmlu:${String(r.id)}`,
      source: 'MMLU-VI' as const,
      subject: String(r.id).split('/')[0],
      question: String(r.question),
      choices: r.choices as string[],
      answer: Number(r.answer),
    }));
}

const VNHSGE = join(RAW, 'vnhsge', 'Dataset', 'VNHSGE-V', 'JSON format');

/** Tên đề thật theo năm từ tên file: MET_His_IE_2021 → "Đề minh họa 2021" */
export function examName(file: string): string | undefined {
  const ie = /_IE_(\d{4})$/.exec(file);
  if (ie) return `Đề minh họa ${ie[1]} (Bộ GD&ĐT)`;
  const oe = /_OE_(\d{4})_(\d+)$/.exec(file);
  if (oe) return `Đề thi chính thức ${oe[1]}, mã ${oe[2]}`;
  return undefined;
}

/** VNHSGE bản tiếng Việt, theo thư mục môn (History, Geography...) */
export function loadVnhsge(subject: string): RawQuestion[] {
  const out: RawQuestion[] = [];
  // Đề thật (eval/test) đọc trước: khi loại câu trùng thì giữ câu trong đề, bỏ bản luyện
  for (const split of ['eval', 'test', 'train']) {
    const dir = join(VNHSGE, split, subject);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
      const name = file.replace(/\.json$/, '');
      const exam = examName(name);
      const rows = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, string>[];
      for (const q of rows) {
        out.push({
          ref: `vnhsge:${q.ID ?? `${name}_${out.length}`}`,
          source: 'VNHSGE',
          subject,
          question: q.Question ?? '',
          answer: q.Choice,
          explanation: q.Explanation,
          imageRef: q.Image_Question,
          exam,
        });
      }
    }
  }
  return out;
}
