/**
 * Chạy trọn luồng học viên qua API thật: học -> ôn -> thi thử -> thi chính thức -> xem kết quả.
 * Dùng: npx ts-node scripts/dataset/flow.ts [slug]   (API_URL mặc định http://localhost:3000/api)
 */
/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- script kiểm thử, phản hồi JSON không định kiểu */
import { randomUUID } from 'node:crypto';

const API = process.env.API_URL ?? 'http://localhost:3000/api';
const slug = process.argv[2] ?? 'lich-su-thpt';
let token = '';

async function call(
  method: string,
  path: string,
  body?: unknown,
): Promise<any> {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      `${method} ${path} -> ${res.status} ${JSON.stringify(data)}`,
    );
  }
  return data;
}

/** Chọn phương án đầu tiên cho mọi câu; trả về mảng [questionId, optionId]. */
const firstPicks = (questions: any[]): [string, string][] =>
  questions.map((q) => [q.questionId, q.options[0].id]);

async function step(name: string, fn: () => Promise<string>) {
  try {
    console.log(`[OK] ${name}: ${await fn()}`);
  } catch (e) {
    console.error(`[LỖI] ${name}: ${(e as Error).message}`);
    process.exitCode = 1;
    throw e;
  }
}

async function main() {
  let course: any;
  let attempt: any;
  let exams: any[] = [];
  let openExam: any;
  const sessionId = randomUUID();

  await step('1. Đăng nhập hv', async () => {
    const r = await call('POST', '/auth/login', {
      email: 'hv@hton.local',
      password: 'Hocvien@123',
    });
    token = r.accessToken;
    return r.user.email;
  });

  await step('2. Học 1 bài và đánh dấu hoàn thành', async () => {
    course = await call('GET', `/courses/${slug}`);
    // Chương đầu có thể không có bài (không tìm được bài Wikipedia)
    const lesson = course.chapters.find((c: any) => c.lessons.length > 0)
      ?.lessons[0];
    if (!lesson) throw new Error('Khóa không có bài học nào');
    const r = await call('PUT', `/lessons/${lesson.id}/progress`, {
      completed: true,
    });
    return `${lesson.title} (${JSON.stringify(r)})`;
  });

  await step('3. Ôn theo chủ đề', async () => {
    const opts = await call('GET', `/courses/${course.id}/practice-options`);
    const topic = opts.topics[0];
    attempt = await call('POST', '/practice/topic', {
      courseId: course.id,
      topicIds: [topic.id],
      count: 5,
    });
    for (const [q, o] of firstPicks(attempt.questions)) {
      await call('PUT', `/practice/${attempt.id}/answers/${q}`, {
        selectedOptionIds: [o],
      });
    }
    const r = await call('POST', `/practice/${attempt.id}/submit`);
    return `${topic.name}: ${r.correctCount}/${r.totalCount}, điểm ${r.score}`;
  });

  await step('4. Thi thử', async () => {
    const opts = await call('GET', `/courses/${course.id}/practice-options`);
    const bp = opts.blueprints.find((b: any) => b.title.startsWith('Thi thử:'));
    if (!bp) throw new Error('Không có đề "Thi thử: ..." đã công bố');
    attempt = await call('POST', '/practice/mock', { blueprintId: bp.id });
    for (const [q, o] of firstPicks(attempt.questions)) {
      await call('PUT', `/practice/${attempt.id}/answers/${q}`, {
        selectedOptionIds: [o],
      });
    }
    const r = await call('POST', `/practice/${attempt.id}/submit`);
    return `${bp.title}: ${r.correctCount}/${r.totalCount}, điểm ${r.score}`;
  });

  await step('5. Thi chính thức (bắt đầu, lưu, nộp, chờ chấm)', async () => {
    exams = await call('GET', '/exams');
    openExam = exams.find(
      (e) => e.course.slug === slug && e.title.startsWith('Kỳ thi chính thức:'),
    );
    if (!openExam) throw new Error('Không thấy kỳ thi chính thức của khóa này');
    const v = await call('POST', `/exams/${openExam.id}/start`, { sessionId });
    const now = new Date().toISOString();
    await call('PUT', `/exams/${openExam.id}/attempt/answers`, {
      sessionId,
      answers: v.questions.map((q: any) => ({
        questionId: q.questionId,
        selectedOptionIds: [q.options[0].id],
        clientSavedAt: now,
      })),
    });
    await call('POST', `/exams/${openExam.id}/attempt/submit`, { sessionId });
    for (let i = 0; i < 30; i++) {
      const r = await call('GET', `/exams/${openExam.id}/attempt`);
      if (!r.grading) {
        // Điểm chỉ công bố khi kỳ thi đã đóng nên có thể là null
        return `${r.status}, điểm ${r.score ?? 'chưa công bố (kỳ thi còn mở)'}`;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('Quá 30 giây vẫn chưa chấm xong');
  });

  await step('6. Xem kết quả các kỳ thi', async () => {
    const list: any[] = await call('GET', '/exams');
    const done = list.find(
      (e) => e.course.slug === slug && e.title.startsWith('Kỳ thi đã kết thúc'),
    );
    if (!done) throw new Error('Không thấy kỳ thi đã kết thúc (mẫu)');
    const mine = list.find((e) => e.id === openExam.id);
    const d = await call('GET', `/exams/${done.id}/attempt`);
    return `mẫu: ${d.correctCount}/${d.totalCount}, điểm ${d.score}; vừa nộp: trạng thái ${mine.state}, điểm ${mine.score ?? 'chưa công bố'}`;
  });
}

main().catch(() => undefined);
