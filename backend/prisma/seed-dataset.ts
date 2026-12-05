/**
 * Nạp bộ dữ liệu chuẩn hóa (prisma/dataset/*.json, dựng bằng scripts/dataset/build.ts)
 * vào DB. Chạy offline, chạy lại không nhân đôi: khóa học theo slug, câu hỏi theo
 * nội dung đã chuẩn hóa trong khóa, chương/bài/chủ đề/đề ôn theo tên. Kỳ thi
 * của bộ dữ liệu được tạo lại mỗi lần chạy (giờ mở/đóng theo thời điểm chạy).
 *
 *   npm run seed:dataset
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Difficulty,
  LessonType,
  PrismaClient,
  QuestionSource,
  QuestionStatus,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';
import { normalizeContent } from '../src/questions/normalize';
import { validateOptions } from '../src/questions/question-rules';
import type { DatasetCourse, DatasetExam } from '../scripts/dataset/build';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
// cwd = backend/ khi chạy local, /app trong container: cả hai đều có prisma/dataset
const DIR = join(process.cwd(), 'prisma', 'dataset');
const HOUR = 60 * 60 * 1000;

async function user(email: string, password: string, fullName: string, role: Role) {
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, fullName, role, passwordHash: await bcrypt.hash(password, 10) },
  });
}

async function seedCourse(data: DatasetCourse, instructorId: string, studentId: string) {
  const course = await prisma.course.upsert({
    where: { slug: data.slug },
    update: { title: data.title, description: data.description },
    create: {
      slug: data.slug,
      title: data.title,
      description: data.description,
      instructorId,
      published: true,
    },
  });

  // Chương và bài học (theo tên)
  const lessonIds = new Map<string, string>();
  for (const [i, ch] of data.chapters.entries()) {
    const chapter =
      (await prisma.chapter.findFirst({ where: { courseId: course.id, title: ch.title } })) ??
      (await prisma.chapter.create({ data: { courseId: course.id, title: ch.title, position: i } }));
    for (const [j, l] of ch.lessons.entries()) {
      const fields = {
        type: l.type === 'VIDEO' ? LessonType.VIDEO : LessonType.READING,
        content: l.content,
        videoUrl: l.videoUrl ?? null,
        durationSec: l.durationSec ?? 0,
      };
      const existing = await prisma.lesson.findFirst({
        where: { chapterId: chapter.id, title: l.title },
      });
      const lesson = existing
        ? await prisma.lesson.update({ where: { id: existing.id }, data: fields })
        : await prisma.lesson.create({
            data: { chapterId: chapter.id, title: l.title, position: j, ...fields },
          });
      lessonIds.set(l.title, lesson.id);
    }
  }

  // Chủ đề
  const topicIds = new Map<string, string>();
  for (const name of data.topics) {
    const t = await prisma.topic.upsert({
      where: { courseId_name: { courseId: course.id, name } },
      update: {},
      create: { courseId: course.id, name },
    });
    topicIds.set(name, t.id);
  }

  // Câu hỏi: bỏ qua câu đã có (cùng nội dung chuẩn hóa) trong ngân hàng khóa này
  const existing = new Set(
    (
      await prisma.question.findMany({
        where: { courseId: course.id, ownerId: null },
        select: { content: true },
      })
    ).map((q) => normalizeContent(q.content)),
  );
  let created = 0;
  let invalid = 0;
  const pending = data.questions.filter((q) => !existing.has(normalizeContent(q.content)));
  for (let i = 0; i < pending.length; i += 200) {
    const batch = pending.slice(i, i + 200).filter((q) => {
      // Dùng đúng luật phương án của ngân hàng câu hỏi
      const ok = validateOptions(QuestionType.SINGLE, q.options) === null;
      if (!ok) invalid++;
      return ok;
    });
    await prisma.$transaction(
      batch.map((q) =>
        prisma.question.create({
          data: {
            courseId: course.id,
            topicId: topicIds.get(q.topic)!,
            lessonId: q.lesson ? (lessonIds.get(q.lesson) ?? null) : null,
            createdById: instructorId,
            type: QuestionType.SINGLE,
            difficulty: q.difficulty as Difficulty,
            content: q.content,
            explanation: q.explanation,
            source: QuestionSource.IMPORT,
            status: QuestionStatus.ACTIVE,
            options: {
              create: q.options.map((o, position) => ({
                content: o.content,
                isCorrect: o.isCorrect,
                position,
              })),
            },
          },
        }),
      ),
    );
    created += batch.length;
  }

  // Đề ôn (theo tên): đổi luật thì thay luật
  for (const b of data.blueprints) {
    const rules = b.rules.map((r) => ({
      topicId: topicIds.get(r.topic)!,
      difficulty: r.difficulty as Difficulty,
      count: r.count,
    }));
    const bp = await prisma.examBlueprint.findFirst({ where: { courseId: course.id, title: b.title } });
    if (bp) {
      await prisma.$transaction([
        prisma.blueprintRule.deleteMany({ where: { blueprintId: bp.id } }),
        prisma.examBlueprint.update({
          where: { id: bp.id },
          data: { durationSec: b.durationSec, published: true, rules: { create: rules } },
        }),
      ]);
    } else {
      await prisma.examBlueprint.create({
        data: {
          courseId: course.id,
          title: b.title,
          durationSec: b.durationSec,
          published: true,
          rules: { create: rules },
        },
      });
    }
  }

  // Kỳ thi: tạo lại mỗi lần chạy để giờ mở/đóng luôn mới
  for (const e of data.exams) {
    await prisma.exam.deleteMany({ where: { courseId: course.id, title: e.title } });
    await createExam(course.id, instructorId, studentId, e, topicIds);
  }

  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentId, courseId: course.id } },
    update: {},
    create: { userId: studentId, courseId: course.id },
  });
  console.log(
    `${data.slug}: ${created} câu mới (${data.questions.length - pending.length} đã có` +
      `${invalid ? `, ${invalid} không qua luật` : ''}), ${data.blueprints.length} đề ôn, ${data.exams.length} kỳ thi`,
  );
}

async function createExam(
  courseId: string,
  createdById: string,
  studentId: string,
  e: DatasetExam,
  topicIds: Map<string, string>,
) {
  const now = Date.now();
  const closed = e.kind === 'CLOSED';
  const rules = e.rules.map((r) => ({
    topicId: topicIds.get(r.topic)!,
    difficulty: r.difficulty as Difficulty,
    count: r.count,
  }));
  const exam = await prisma.exam.create({
    data: {
      courseId,
      createdById,
      title: e.title,
      opensAt: new Date(now - (closed ? 26 : 1) * HOUR),
      closesAt: new Date(now + (closed ? -24 : 30 * 24) * HOUR),
      durationSec: e.durationSec,
      status: 'PUBLISHED',
      rules: { create: rules },
      candidates: { create: { userId: studentId } },
    },
    include: { candidates: true },
  });
  if (!closed) return;

  // Kỳ thi đã kết thúc: bài làm mẫu đã chấm của học viên mẫu (đúng khoảng 60%)
  const picked = (
    await Promise.all(
      rules.map((r) =>
        prisma.question.findMany({
          where: { courseId, topicId: r.topicId, difficulty: r.difficulty, status: 'ACTIVE', ownerId: null },
          take: r.count,
          orderBy: { createdAt: 'asc' },
          include: { options: { orderBy: { position: 'asc' } } },
        }),
      ),
    )
  ).flat();
  const answers = picked.map((q, position) => {
    const right = position % 5 < 3;
    const correct = q.options.filter((o) => o.isCorrect).map((o) => o.id);
    const wrong = q.options.find((o) => !o.isCorrect)?.id;
    return {
      position,
      questionId: q.id,
      snapshot: {
        type: q.type,
        content: q.content,
        options: q.options.map((o) => ({ id: o.id, content: o.content, isCorrect: o.isCorrect })),
      },
      selectedOptionIds: right || !wrong ? correct : [wrong],
      isCorrect: right || !wrong,
    };
  });
  const correctCount = answers.filter((a) => a.isCorrect).length;
  const finished = new Date(now - 25 * HOUR);
  await prisma.examAttempt.create({
    data: {
      candidateId: exam.candidates[0].id,
      status: 'GRADED',
      startedAt: new Date(finished.getTime() - 40 * 60 * 1000),
      deadlineAt: finished,
      submittedAt: finished,
      gradedAt: finished,
      totalCount: answers.length,
      correctCount,
      score: answers.length ? Math.round((correctCount / answers.length) * 1000) / 100 : 0,
      questions: { create: answers },
    },
  });
}

async function main() {
  const index = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8')) as {
    path: { slug: string; title: string; description: string };
    courses: string[];
  };
  const gv = await user('gv@hton.local', 'Giangvien@123', 'Giảng viên mẫu', Role.INSTRUCTOR);
  const hv = await user('hv@hton.local', 'Hocvien@123', 'Học viên mẫu', Role.STUDENT);

  const courseIds: string[] = [];
  for (const slug of index.courses) {
    const data = JSON.parse(readFileSync(join(DIR, `${slug}.json`), 'utf8')) as DatasetCourse;
    await seedCourse(data, gv.id, hv.id);
    courseIds.push((await prisma.course.findUniqueOrThrow({ where: { slug } })).id);
  }

  // Lộ trình gom mọi khóa của bộ dữ liệu
  const path = await prisma.learningPath.upsert({
    where: { slug: index.path.slug },
    update: { title: index.path.title, description: index.path.description },
    create: { ...index.path, createdById: gv.id, published: true },
  });
  await prisma.$transaction([
    prisma.learningPathCourse.deleteMany({ where: { pathId: path.id } }),
    prisma.learningPathCourse.createMany({
      data: courseIds.map((courseId, position) => ({ pathId: path.id, courseId, position })),
    }),
  ]);
  console.log(`Lộ trình: /paths/${index.path.slug} (${courseIds.length} khóa)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
