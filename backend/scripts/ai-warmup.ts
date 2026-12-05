/**
 * Chạy trước buổi demo: thử gọi AI và sinh sẵn cache giải thích
 * cho các câu của đề thi thử mẫu, để lúc demo không phải chờ AI.
 * Dùng đúng model như backend (đọc .env: GEMINI_API_KEY, GEMINI_MODEL_FAST).
 *
 *   npx ts-node scripts/ai-warmup.ts
 *   npx ts-node scripts/ai-warmup.ts nhap-mon-lap-trinh-web
 */
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { GeminiAiClient } from '../src/ai/ai-client';
import { explain } from '../src/ai/ai-tasks';
import { PrismaClient } from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
const config = {
  get: (key: string) => process.env[key],
} as unknown as ConfigService;

async function main() {
  const slug = process.argv[2] ?? 'nhap-mon-lap-trinh-web';
  const ai = new GeminiAiClient(config);
  if (!ai.available) throw new Error('AI chưa được bật (thiếu GEMINI_API_KEY?)');

  let t0 = Date.now();
  await ai.completeText({
    task: 'WARMUP',
    tier: 'fast',
    system: 'Trả lời đúng một chữ.',
    prompt: 'Chào',
    maxTokens: 1000,
    timeoutMs: 120_000,
  });
  console.log(`Gọi thử model ${ai.fastModel}: ${Date.now() - t0} ms`);

  // Câu đang dùng thuộc các ô của đề thi thử đã công bố trong khóa
  const course = await prisma.course.findUniqueOrThrow({
    where: { slug },
    include: { blueprints: { where: { published: true }, include: { rules: true } } },
  });
  const rules = course.blueprints.flatMap((b) => b.rules);
  const questions = await prisma.question.findMany({
    where: {
      courseId: course.id,
      status: 'ACTIVE',
      ownerId: null,
      OR: rules.map((r) => ({ topicId: r.topicId, difficulty: r.difficulty })),
    },
    include: {
      options: { orderBy: { position: 'asc' } },
      lesson: { select: { title: true, content: true } },
      aiExplanation: true,
    },
  });

  let made = 0;
  let failed = 0;
  t0 = Date.now();
  for (const q of questions) {
    // Đã có giải thích của đúng model đang dùng thì bỏ qua (cùng điều kiện với backend)
    if (q.aiExplanation?.model === ai.fastModel) continue;
    try {
      const r = await explain(ai, {
        question: q.content,
        options: q.options,
        teacherExplanation: q.explanation,
        lesson: q.lesson ?? undefined,
      });
      const data = { content: r.text, model: r.usage.model };
      await prisma.aiExplanation.upsert({
        where: { questionId: q.id },
        create: { questionId: q.id, ...data },
        update: data,
      });
      made++;
    } catch (e) {
      failed++;
      console.warn(`Bỏ qua câu "${q.content.slice(0, 40)}": ${(e as Error).message}`);
    }
  }
  console.log(
    `Cache giải thích: ${made} câu mới, ${questions.length - made - failed} câu đã có, ${failed} câu lỗi (${Date.now() - t0} ms)`,
  );
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
