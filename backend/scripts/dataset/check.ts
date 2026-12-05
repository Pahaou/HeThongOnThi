/**
 * Kiểm tra sau khi seed: mỗi đề ôn đã công bố và mỗi kỳ thi của các khóa trong bộ
 * dữ liệu sinh đề thành công 5 lần liên tiếp bằng đúng thuật toán của hệ thống
 * (buildPaper + kho câu ACTIVE), và in số dòng các bảng để so giữa hai lần seed.
 *
 *   npx ts-node scripts/dataset/check.ts
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '../../src/generated/prisma/client';
import { buildPaper } from '../../src/practice/grading';
import { loadPools, poolKey } from '../../src/practice/question-pool';
import type { PrismaService } from '../../src/prisma/prisma.service';
import { GENERAL_TOPIC } from './build';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const { courses } = JSON.parse(
    readFileSync(join(process.cwd(), 'prisma', 'dataset', 'index.json'), 'utf8'),
  ) as { courses: string[] };
  let failed = 0;
  for (const slug of courses) {
    const course = await prisma.course.findUniqueOrThrow({
      where: { slug },
      include: {
        blueprints: { where: { published: true }, include: { rules: true } },
        exams: { include: { rules: { include: { topic: true } } } },
        chapters: { select: { title: true } },
      },
    });
    const pools = await loadPools(prisma as unknown as PrismaService, course.id);
    // Kỳ thi đề thật: chủ đề riêng của đề, luật phải lấy hết đúng số câu đang có
    const practice = new Set([...course.chapters.map((c) => c.title), GENERAL_TOPIC]);
    for (const e of course.exams) {
      for (const r of e.rules.filter((x) => !practice.has(x.topic.name))) {
        const size = pools.get(poolKey(r.topicId, r.difficulty))?.length ?? 0;
        if (size !== r.count) {
          failed++;
          console.log(
            `ĐỀ THẬT LỆCH: ${slug} / ${e.title} / ${r.topic.name} ${r.difficulty}: kho ${size}, luật ${r.count}`,
          );
        }
      }
    }
    const papers = [
      ...course.blueprints.map((b) => ({ name: b.title, rules: b.rules })),
      ...course.exams.map((e) => ({ name: e.title, rules: e.rules })),
    ];
    for (const p of papers) {
      for (let i = 0; i < 5; i++) {
        const r = buildPaper(p.rules, (rule) => pools.get(poolKey(rule.topicId, rule.difficulty)) ?? []);
        if (!r.ok) {
          failed++;
          console.log(`THIẾU CÂU: ${slug} / ${p.name}`);
          break;
        }
      }
    }
    console.log(`${slug}: ${papers.length} đề × 5 lần sinh đề`);
  }
  const tables = ['course', 'chapter', 'lesson', 'topic', 'question', 'questionOption', 'examBlueprint', 'exam', 'learningPath'] as const;
  const counts = await Promise.all(
    tables.map((t) => (prisma[t] as unknown as { count: () => Promise<number> }).count()),
  );
  console.log('Số dòng:', tables.map((t, i) => `${t}=${counts[i]}`).join(' '));
  if (failed) {
    console.log(`${failed} đề không sinh được`);
    process.exitCode = 1;
  }
}

main().finally(() => void prisma.$disconnect());
