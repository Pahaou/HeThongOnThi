/**
 * Tải dữ liệu thô về scripts/data/raw (đã gitignore). Chỉ ba nguồn đã duyệt:
 * VMLU, MMLU tiếng Việt (VLSP 2023), VNHSGE. Chạy lại thì bỏ qua file đã có.
 *
 *   npx ts-node scripts/dataset/download.ts
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAW } from './sources';

const UA = { 'User-Agent': 'HTON-dataset-builder/1.0 (education project)' };

async function save(url: string, file: string) {
  if (existsSync(file)) return;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log(`tải ${file}`);
}

async function vmlu() {
  const dir = join(RAW, 'vmlu');
  mkdirSync(dir, { recursive: true });
  for (const f of ['test', 'valid', 'train'])
    await save(`https://huggingface.co/datasets/tridm/VMLU/resolve/main/${f}.jsonl`, join(dir, `${f}.jsonl`));
  for (const f of ['README.md', 'LICENSE.txt'])
    await save(`https://raw.githubusercontent.com/ZaloAI-Jaist/VMLU/main/${f}`, join(dir, f));
}

// Không có parquet reader: đọc qua API datasets-server chính thức, 100 dòng mỗi lần
async function mmlu() {
  const dir = join(RAW, 'mmlu-vlsp');
  mkdirSync(dir, { recursive: true });
  for (const split of ['dev', 'validation', 'test']) {
    const file = join(dir, `${split}.jsonl`);
    if (existsSync(file)) continue;
    const lines: string[] = [];
    for (let offset = 0, total = 1; offset < total; offset += 100) {
      const url = `https://datasets-server.huggingface.co/rows?dataset=vlsp-2023-vllm/mmlu&config=default&split=${split}&offset=${offset}&length=100`;
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      const page = (await res.json()) as { num_rows_total: number; rows: { row: unknown }[] };
      total = page.num_rows_total;
      lines.push(...page.rows.map((r) => JSON.stringify(r.row)));
    }
    writeFileSync(file, lines.join('\n') + '\n');
    console.log(`tải ${file} (${lines.length} dòng)`);
  }
}

function vnhsge() {
  const dir = join(RAW, 'vnhsge');
  if (existsSync(dir)) return;
  const r = spawnSync('git', ['clone', '-q', '--depth', '1', 'https://github.com/Xdao85/VNHSGE.git', dir], {
    stdio: 'inherit',
  });
  if (r.status !== 0) throw new Error('git clone VNHSGE lỗi');
}

(async () => {
  await vmlu();
  await mmlu();
  vnhsge();
  console.log(`Xong: ${RAW}`);
})().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
