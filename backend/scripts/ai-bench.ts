/**
 * Đo sinh câu hỏi và giải thích AI qua API thật của app (xem docs/hieu-nang.md).
 * Có route `/stream` thì đo route đó, không thì đo bản trả JSON một lần. Cần backend đang chạy,
 * DB có bộ dữ liệu (npm run seed:dataset) và hai tài khoản mẫu; dọn mọi thứ đã tạo, trừ ai_usages.
 *
 *   npx ts-node scripts/ai-bench.ts http://localhost:3000 ../docs/do-ai/ket-qua.json
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient } from '../src/generated/prisma/client';

const [base = 'http://localhost:3000', out] = process.argv.slice(2);
const SLUG = 'he-thong-may-tinh-mang-bao-mat';
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function call(token: string, method: string, path: string, body?: object | FormData) {
  const t0 = Date.now();
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body && !(body instanceof FormData) && { 'Content-Type': 'application/json' }),
    },
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  });
  let text = '';
  let firstMs: number | null = null;
  for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    if (firstMs === null && text.includes('event: question')) firstMs = Date.now() - t0;
  }
  const ms = Date.now() - t0;
  const sse = res.headers.get('content-type')?.includes('event-stream');
  const last = sse ? text.trim().split('\n\n').at(-1)! : '';
  const json = JSON.parse(sse ? last.slice(last.indexOf('data: ') + 6) : text || 'null');
  const ok = res.ok && !last.startsWith('event: error');
  // Bản cũ: câu đầu tiên hiện cùng lúc với câu cuối
  return { status: res.status, ok, firstMs: firstMs ?? (ok ? ms : null), ms, json };
}

/** Route SSE nếu có, bản backend cũ thì route JSON */
async function generate(token: string, path: string, body: object | FormData) {
  const r = await call(token, 'POST', `${path}/stream`, body);
  return r.status === 404 ? call(token, 'POST', path, body) : r;
}

async function login(email: string, password: string) {
  const { json } = await call('', 'POST', '/auth/login', { email, password });
  return json as { accessToken: string; user: { id: string } };
}

async function main() {
  const gv = await login('gv2@hton.local', 'Giangvien@123');
  const hv = await login('hv@hton.local', 'Hocvien@123');
  const course = await prisma.course.findUniqueOrThrow({
    where: { slug: SLUG },
    include: { topics: true, chapters: { include: { lessons: true } } },
  });
  const topic = course.topics.find((t) => t.name === 'Mạng máy tính') ?? course.topics[0];
  const lesson = course.chapters.flatMap((c) => c.lessons).find((l) => l.title === 'Kiến trúc máy tính')!;

  const results: object[] = [];
  const measure = async (name: string, userId: string, run: () => ReturnType<typeof call>) => {
    const since = new Date();
    const { json, ...r } = await run();
    const usage = await prisma.aiUsage.findMany({
      where: { userId, createdAt: { gte: since } },
      select: { feature: true, status: true, model: true, inputTokens: true, outputTokens: true, error: true },
    });
    const row = { name, ...r, response: json, usage };
    results.push(row);
    console.log(name, JSON.stringify({ ...r, usage }));
    return row;
  };

  const startedAt = new Date();
  const temp: string[] = [];
  try {
    await measure('Sinh 5 câu bù ô thiếu (GV)', gv.user.id, () =>
      call(gv.accessToken, 'POST', `/manage/courses/${course.id}/ai/fill-gap`, {
        topicId: topic.id, difficulty: 'MEDIUM', count: 5,
      }),
    );
    await measure('Bộ câu cá nhân 5 câu từ bài học (HV)', hv.user.id, () =>
      generate(hv.accessToken, '/ai/personal-sets', {
        courseId: course.id, topicId: topic.id, lessonId: lesson.id, difficulty: 'MEDIUM', count: 5,
      }),
    );
    for (let run = 1; run <= 3; run++) {
      const c = await prisma.course.create({
        data: {
          slug: `ai-bench-${Date.now()}`, title: 'Đo AI', instructorId: gv.user.id,
          topics: { create: { name: 'HTTP' } },
        },
        include: { topics: true },
      });
      temp.push(c.id);
      const form = new FormData();
      form.set('topicId', c.topics[0].id);
      form.set('difficulty', 'MEDIUM');
      form.set('count', '10');
      form.set('text', readFileSync(join(__dirname, 'fixtures/http.md'), 'utf8'));
      const row = await measure(`Sinh 10 câu từ http.md, lần ${run} (GV)`, gv.user.id, () =>
        generate(gv.accessToken, `/manage/courses/${c.id}/ai/generate-questions`, form),
      );
      Object.assign(row, {
        questions: await prisma.question.findMany({
          where: { courseId: c.id },
          select: {
            type: true, content: true, explanation: true, sourceExcerpt: true,
            options: { select: { content: true, isCorrect: true } },
          },
        }),
      });
    }

    // Nộp một bài ôn sai cả 3 câu, đợi tối đa 60 giây cho job sinh sẵn rồi mới bấm "Giải thích"
    const started = await call(hv.accessToken, 'POST', '/practice/topic', { courseId: course.id, count: 3 });
    const attemptId = (started.json as { id: string }).id;
    try {
      const answers = await prisma.practiceAnswer.findMany({
        where: { attemptId },
        include: { question: { include: { options: true } } },
      });
      const ids = answers.map((a) => a.questionId);
      for (const a of answers) {
        const wrong = a.question.options.find((o) => !o.isCorrect)!;
        await call(hv.accessToken, 'PUT', `/practice/${attemptId}/answers/${a.questionId}`, {
          selectedOptionIds: [wrong.id],
        });
      }
      const cachedBefore = await prisma.aiExplanation.count({ where: { questionId: { in: ids } } });
      const t0 = Date.now();
      await measure('Nộp bài ôn 3 câu sai (HV)', hv.user.id, () =>
        call(hv.accessToken, 'POST', `/practice/${attemptId}/submit`),
      );
      let cached = 0;
      while (cached < ids.length && Date.now() - t0 < 60_000) {
        await new Promise((r) => setTimeout(r, 250));
        cached = await prisma.aiExplanation.count({ where: { questionId: { in: ids } } });
      }
      results.push({ name: 'Giải thích có trong cache sau khi nộp', cachedBefore, cached, ms: Date.now() - t0 });
      console.log('cache', cachedBefore, '->', cached, Date.now() - t0, 'ms');
      for (const id of ids)
        await measure('Bấm "Giải thích" (HV)', hv.user.id, () =>
          call(hv.accessToken, 'POST', `/ai/questions/${id}/explain`),
        );
      await prisma.aiExplanation.deleteMany({
        where: { questionId: { in: ids }, createdAt: { gte: startedAt } },
      });
    } finally {
      await prisma.practiceAttempt.delete({ where: { id: attemptId } });
    }
  } finally {
    await prisma.questionSet.deleteMany({ where: { ownerId: hv.user.id, createdAt: { gte: startedAt } } });
    await prisma.question.deleteMany({
      where: {
        OR: [
          { courseId: { in: temp } },
          { courseId: course.id, createdById: { in: [gv.user.id, hv.user.id] }, createdAt: { gte: startedAt } },
        ],
      },
    });
    await prisma.course.deleteMany({ where: { id: { in: temp } } });
    if (out) writeFileSync(out, JSON.stringify({ startedAt, base, results }, null, 2) + '\n');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
