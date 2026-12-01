/**
 * Chuyển dataset VMLU (jsonl) thành file Excel để nhập vào ngân hàng câu hỏi
 * qua màn "Nhập từ Excel". Tải dữ liệu trước (xem README, mục "Dữ liệu câu hỏi").
 *
 *   npx ts-node scripts/vmlu-to-xlsx.ts
 *   npx ts-node scripts/vmlu-to-xlsx.ts --subjects 13,20 --out scripts/data/vmlu/out
 */
import { Workbook } from 'exceljs';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  IMPORT_COLUMNS,
  MAX_IMPORT_ROWS,
  parseRow,
} from '../src/questions/excel-import';
import { convertRow, VMLU_SUBJECTS, type VmluRow } from './vmlu';

const DATA_DIR = join(__dirname, 'data', 'vmlu');
const FILES = ['test', 'valid', 'train'];

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const subjects = arg('subjects', Object.keys(VMLU_SUBJECTS).join(','))
    .split(',')
    .map((s) => s.trim().padStart(2, '0'));
  const unknown = subjects.filter((s) => !VMLU_SUBJECTS[s]);
  if (unknown.length) {
    throw new Error(
      `Mã môn không hỗ trợ: ${unknown.join(', ')}. Dùng: ${Object.keys(VMLU_SUBJECTS).join(', ')}`,
    );
  }
  const outDir = arg('out', join(DATA_DIR, 'out'));

  const kept: string[][] = [];
  const seen = new Set<string>();
  const skipped = new Map<string, number>();
  const perSubject = new Map<string, number>();
  const skip = (reason: string) =>
    skipped.set(reason, (skipped.get(reason) ?? 0) + 1);

  for (const file of FILES) {
    const path = join(DATA_DIR, `${file}.jsonl`);
    if (!existsSync(path)) throw new Error(`Chưa tải ${path}`);
    const rows = readFileSync(path, 'utf8')
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as VmluRow);
    const withAnswer = rows.filter((r) => /^[A-F]$/i.test((r.answer ?? '').trim()));
    console.log(
      `${file}.jsonl: ${rows.length} câu, ${withAnswer.length} câu có đáp án`,
    );

    for (const row of rows) {
      const subject = row.id.slice(0, 2);
      if (!subjects.includes(subject)) continue;
      const result = convertRow(row, VMLU_SUBJECTS[subject]);
      if (!result.ok) {
        skip(result.detail ? `${result.reason}: ${result.detail}` : result.reason);
        continue;
      }
      if (seen.has(result.key)) {
        skip('Trùng câu đã lấy');
        continue;
      }
      seen.add(result.key);
      kept.push(result.cells);
      perSubject.set(subject, (perSubject.get(subject) ?? 0) + 1);
    }
  }

  // Kiểm tra lại toàn bộ đầu ra bằng đúng hàm của tính năng import
  const errors = kept.map(parseRow).filter((r) => !r.ok).length;
  if (errors) throw new Error(`${errors} dòng không qua parseRow()`);

  mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  for (let i = 0; i < kept.length; i += MAX_IMPORT_ROWS) {
    const workbook = new Workbook();
    const sheet = workbook.addWorksheet('Câu hỏi');
    sheet.addRow([...IMPORT_COLUMNS]);
    kept.slice(i, i + MAX_IMPORT_ROWS).forEach((r) => sheet.addRow(r));
    const name = join(outDir, `vmlu-cntt-${files.length + 1}.xlsx`);
    await workbook.xlsx.writeFile(name);
    files.push(name);
  }

  console.log('\nLấy theo môn:');
  for (const s of subjects) {
    console.log(`  ${s} ${VMLU_SUBJECTS[s]}: ${perSubject.get(s) ?? 0}`);
  }
  console.log('Bỏ theo lý do:');
  if (skipped.size === 0) console.log('  (không có)');
  for (const [reason, n] of skipped) console.log(`  ${reason}: ${n}`);
  console.log(`\nTổng lấy ${kept.length} câu, parseRow() lỗi 0 dòng.`);
  files.forEach((f) => console.log(`Đã ghi ${f}`));
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
