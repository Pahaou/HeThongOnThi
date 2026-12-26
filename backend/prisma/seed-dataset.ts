/**
 * Nạp bộ dữ liệu chuẩn hóa (prisma/dataset/*.json, dựng bằng scripts/dataset/build.ts)
 * vào DB. Chạy offline, chạy lại không nhân đôi: khóa học theo slug, câu hỏi theo
 * nội dung + phương án đã chuẩn hóa trong khóa (đã có thì cập nhật chủ đề/độ khó/bài/
 * lời giải), chương/bài/chủ đề/đề ôn theo tên; chương, chủ đề không còn trong bộ dữ liệu
 * thì xóa khi an toàn. Kỳ thi đang mở chưa ai làm thì làm mới giờ mở/đóng và luật,
 * đã có bài làm thì giữ nguyên; kỳ thi mẫu đã kết thúc tạo lại mỗi lần chạy.
 *
 *   npm run seed:dataset
 */
import { fillChapterQuestions } from './fill-chapter-questions';
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CourseLevel,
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
import type {
  DatasetCourse,
  DatasetExam,
  DatasetQuestion,
} from '../scripts/dataset/build';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
// cwd = backend/ khi chạy local, /app trong container: cả hai đều có prisma/dataset
const DIR = join(process.cwd(), 'prisma', 'dataset');
const HOUR = 60 * 60 * 1000;

// Cùng khóa nhận dạng câu với bước bỏ trùng của build.ts
const questionKey = (content: string, options: { content: string }[]) =>
  normalizeContent(
    `${content}|${options
      .map((o) => o.content)
      .sort()
      .join('|')}`,
  );

type ExamRuleInput = { topicId: string; difficulty: Difficulty; count: number };

async function user(
  email: string,
  password: string,
  fullName: string,
  role: Role,
) {
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      fullName,
      role,
      passwordHash: await bcrypt.hash(password, 10),
    },
  });
}

async function seedCourse(
  data: DatasetCourse,
  instructorId: string,
  studentId: string,
) {
  const level =
    data.level ?? (data.slug.endsWith('-thpt') ? CourseLevel.THPT : null);
  const course = await prisma.course.upsert({
    where: { slug: data.slug },
    update: {
      title: data.title,
      description: data.description,
      instructorId,
      level,
    },
    create: {
      slug: data.slug,
      title: data.title,
      description: data.description,
      instructorId,
      level,
      published: true,
    },
  });

  // Chương và bài học (theo tên), thứ tự theo bộ dữ liệu
  const lessonIds = new Map<string, string>(); // `${chương}|${bài}`
  const lessonByTitle = new Map<string, string>(); // bài đầu tiên mang tên đó
  for (const [i, ch] of data.chapters.entries()) {
    const found = await prisma.chapter.findFirst({
      where: { courseId: course.id, title: ch.title },
    });
    const chapter = found
      ? await prisma.chapter.update({
          where: { id: found.id },
          data: { position: i },
        })
      : await prisma.chapter.create({
          data: { courseId: course.id, title: ch.title, position: i },
        });
    for (const [j, l] of ch.lessons.entries()) {
      const fields = {
        type: l.type === 'VIDEO' ? LessonType.VIDEO : LessonType.READING,
        content: l.content,
        videoUrl: l.videoUrl ?? null,
        durationSec: l.durationSec ?? 0,
        position: j,
      };
      const existing = await prisma.lesson.findFirst({
        where: { chapterId: chapter.id, title: l.title },
      });
      const lesson = existing
        ? await prisma.lesson.update({
            where: { id: existing.id },
            data: fields,
          })
        : await prisma.lesson.create({
            data: { chapterId: chapter.id, title: l.title, ...fields },
          });
      lessonIds.set(`${ch.title}|${l.title}`, lesson.id);
      if (!lessonByTitle.has(l.title)) lessonByTitle.set(l.title, lesson.id);
    }
  }
  // Câu chỉ ghi tên bài: tìm trong chương cùng tên chủ đề của câu, không có thì bài đầu tiên cùng tên
  const lessonOf = (q: DatasetQuestion) =>
    q.lesson
      ? (lessonIds.get(`${q.topic}|${q.lesson}`) ??
        lessonByTitle.get(q.lesson) ??
        null)
      : null;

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
  const topicId = (name: string) => {
    const id = topicIds.get(name);
    if (!id)
      throw new Error(
        `${data.slug}: chủ đề "${name}" không có trong danh sách topics`,
      );
    return id;
  };
  const rulesOf = (rules: DatasetExam['rules']): ExamRuleInput[] =>
    rules.map((r) => ({
      topicId: topicId(r.topic),
      difficulty: r.difficulty,
      count: r.count,
    }));

  // Câu hỏi: câu đã có (cùng nội dung + phương án chuẩn hóa) thì cập nhật phân loại, chưa có thì tạo
  const existing = new Map(
    (
      await prisma.question.findMany({
        where: { courseId: course.id, ownerId: null },
        select: {
          id: true,
          content: true,
          topicId: true,
          difficulty: true,
          lessonId: true,
          explanation: true,
          options: { select: { content: true } },
        },
      })
    ).map((q) => [questionKey(q.content, q.options), q]),
  );
  let created = 0;
  let invalid = 0;
  const pending: { q: DatasetQuestion; fields: ReturnType<typeof classify> }[] =
    [];
  const updates: ReturnType<typeof prisma.question.update>[] = [];
  function classify(q: DatasetQuestion) {
    return {
      topicId: topicId(q.topic),
      difficulty: q.difficulty,
      lessonId: lessonOf(q),
      explanation: q.explanation,
    };
  }
  for (const q of data.questions) {
    const fields = classify(q);
    const old = existing.get(questionKey(q.content, q.options));
    if (!old) pending.push({ q, fields });
    else if (
      (Object.keys(fields) as (keyof typeof fields)[]).some(
        (k) => old[k] !== fields[k],
      )
    ) {
      updates.push(
        prisma.question.update({ where: { id: old.id }, data: fields }),
      );
    }
  }
  for (let i = 0; i < updates.length; i += 200) {
    await prisma.$transaction(updates.slice(i, i + 200));
  }
  for (let i = 0; i < pending.length; i += 200) {
    const batch = pending.slice(i, i + 200).filter(({ q }) => {
      // Dùng đúng luật phương án của ngân hàng câu hỏi
      const ok = validateOptions(QuestionType.SINGLE, q.options) === null;
      if (!ok) invalid++;
      return ok;
    });
    await prisma.$transaction(
      batch.map(({ q, fields }) =>
        prisma.question.create({
          data: {
            courseId: course.id,
            ...fields,
            createdById: instructorId,
            type: QuestionType.SINGLE,
            content: q.content,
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
    const rules = rulesOf(b.rules);
    const bp = await prisma.examBlueprint.findFirst({
      where: { courseId: course.id, title: b.title },
    });
    if (bp) {
      await prisma.$transaction([
        prisma.blueprintRule.deleteMany({ where: { blueprintId: bp.id } }),
        prisma.examBlueprint.update({
          where: { id: bp.id },
          data: {
            durationSec: b.durationSec,
            published: true,
            rules: { create: rules },
          },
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

  const questionIdsByKey = new Map(
    (
      await prisma.question.findMany({
        where: { courseId: course.id, ownerId: null },
        select: {
          id: true,
          content: true,
          options: { select: { content: true } },
        },
      })
    ).map((q) => [questionKey(q.content, q.options), q.id]),
  );
  const fixedIdsOf = (e: DatasetExam) => {
    const refs = e.questionRefs ?? [];
    const ids = refs.map((ref) => {
      const q = data.questions.find((item) => item.ref === ref);
      return q && questionIdsByKey.get(questionKey(q.content, q.options));
    });
    const missing = refs.filter((_, i) => !ids[i]);
    if (missing.length) {
      throw new Error(
        `${data.slug}: đề "${e.title}" thiếu ${missing.length} câu trong DB (ref: ${missing.join(', ')})`,
      );
    }
    const resolved = ids as string[];
    if (new Set(resolved).size !== resolved.length) {
      throw new Error(
        `${data.slug}: đề "${e.title}" có ref trùng cùng một câu hỏi trong ngân hàng`,
      );
    }
    return resolved;
  };
  // Kỳ thi: mẫu đã kết thúc thì tạo lại; đang mở thì không xóa (giữ thí sinh, bài làm, nhật ký giám thị)
  for (const e of data.exams) {
    const rules = rulesOf(e.rules);
    const questionIds = fixedIdsOf(e);
    if (e.kind === 'CLOSED') {
      await prisma.exam.deleteMany({
        where: { courseId: course.id, title: e.title },
      });
      await createExam(
        course.id,
        instructorId,
        studentId,
        e,
        rules,
        questionIds,
      );
      continue;
    }
    const found = await prisma.exam.findFirst({
      where: { courseId: course.id, title: e.title },
      include: {
        candidates: { select: { attempt: { select: { id: true } } } },
      },
    });
    if (!found) {
      await createExam(
        course.id,
        instructorId,
        studentId,
        e,
        rules,
        questionIds,
      );
    } else if (found.candidates.some((c) => c.attempt)) {
      console.log(
        `${data.slug}: kỳ thi "${e.title}" giữ nguyên (đã có bài làm)`,
      );
    } else {
      await prisma.$transaction([
        prisma.examRule.deleteMany({ where: { examId: found.id } }),
        prisma.exam.update({
          where: { id: found.id },
          data: {
            ...examWindow(e),
            status: 'PUBLISHED',
            questionIds,
            rules: { create: rules },
          },
        }),
        prisma.examCandidate.upsert({
          where: { examId_userId: { examId: found.id, userId: studentId } },
          update: {},
          create: { examId: found.id, userId: studentId },
        }),
      ]);
    }
  }

  // Chương không còn trong bộ dữ liệu: xóa (bài học xóa theo, câu hỏi chỉ mất liên kết bài);
  // chương có bài đã có tiến độ học hoặc tệp đính kèm thì giữ
  const staleChapters = await prisma.chapter.findMany({
    where: {
      courseId: course.id,
      title: { notIn: data.chapters.map((c) => c.title) },
    },
    include: {
      lessons: {
        select: { _count: { select: { progress: true, attachments: true } } },
      },
    },
  });
  for (const ch of staleChapters) {
    if (ch.lessons.some((l) => l._count.progress || l._count.attachments)) {
      console.log(
        `${data.slug}: giữ chương cũ "${ch.title}" (đã có tiến độ học hoặc tệp đính kèm)`,
      );
    } else {
      await prisma.chapter.delete({ where: { id: ch.id } });
    }
  }
  // Chủ đề không còn trong bộ dữ liệu: chỉ xóa khi không còn câu hỏi và không kỳ thi nào dùng
  await prisma.topic.deleteMany({
    where: {
      courseId: course.id,
      name: { notIn: data.topics },
      questions: { none: {} },
      examRules: { none: {} },
    },
  });

  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentId, courseId: course.id } },
    update: {},
    create: { userId: studentId, courseId: course.id },
  });
  console.log(
    `${data.slug}: ${created} câu mới, ${updates.length} câu cập nhật (${data.questions.length - pending.length} đã có` +
      `${invalid ? `, ${invalid} không qua luật` : ''}), ${data.blueprints.length} đề ôn, ${data.exams.length} kỳ thi`,
  );
}

function examWindow(e: DatasetExam) {
  const now = Date.now();
  const closed = e.kind === 'CLOSED';
  return {
    opensAt: new Date(now - (closed ? 26 : 1) * HOUR),
    closesAt: new Date(now + (closed ? -24 : 30 * 24) * HOUR),
    durationSec: e.durationSec,
  };
}

async function createExam(
  courseId: string,
  createdById: string,
  studentId: string,
  e: DatasetExam,
  rules: ExamRuleInput[],
  questionIds: string[],
) {
  const now = Date.now();
  const exam = await prisma.exam.create({
    data: {
      courseId,
      createdById,
      title: e.title,
      ...examWindow(e),
      status: 'PUBLISHED',
      questionIds,
      rules: { create: rules },
      candidates: { create: { userId: studentId } },
    },
    include: { candidates: true },
  });
  if (e.kind !== 'CLOSED') return;

  // Kỳ thi đã kết thúc: bài làm mẫu đã chấm của học viên mẫu (đúng khoảng 60%)
  const picked = (
    await Promise.all(
      rules.map((r) =>
        prisma.question.findMany({
          where: {
            courseId,
            topicId: r.topicId,
            difficulty: r.difficulty,
            status: 'ACTIVE',
            ownerId: null,
          },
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
        options: q.options.map((o) => ({
          id: o.id,
          content: o.content,
          isCorrect: o.isCorrect,
        })),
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
      score: answers.length
        ? Math.round((correctCount / answers.length) * 1000) / 100
        : 0,
      questions: { create: answers },
    },
  });
}

async function main() {
  const index = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8')) as {
    path: { slug: string; title: string; description: string };
    courses: string[];
  };
  const gv = await user(
    'gv@hton.local',
    'Giangvien@123',
    'Giảng viên mẫu',
    Role.INSTRUCTOR,
  );
  // Hai khóa CNTT thuộc giảng viên thứ hai; chạy lại trên DB cũ sẽ chia lại chủ khóa
  const gv2 = await user(
    'gv2@hton.local',
    'Giangvien@123',
    'Giảng viên CNTT',
    Role.INSTRUCTOR,
  );
  const cntt = new Set([
    'nhap-mon-khoa-hoc-may-tinh',
    'he-thong-may-tinh-mang-bao-mat',
  ]);
  const hv = await user(
    'hv@hton.local',
    'Hocvien@123',
    'Học viên mẫu',
    Role.STUDENT,
  );

  const load = (slug: string) =>
    JSON.parse(
      readFileSync(join(DIR, `${slug}.json`), 'utf8'),
    ) as DatasetCourse;
  const courseIds: string[] = [];
  for (const slug of index.courses) {
    await seedCourse(load(slug), cntt.has(slug) ? gv2.id : gv.id, hv.id);
    courseIds.push(
      (await prisma.course.findUniqueOrThrow({ where: { slug } })).id,
    );
  }

  // Soạn tay, không do build.ts dựng (build ghi lại index.json) và không thuộc lộ trình CNTT/THPT
  await seedCourse(load('tieng-trung'), gv.id, hv.id);
  // Khóa mẫu cấp 2 (THCS), soạn tay
  // Trang Khóa học xếp khóa mới tạo lên trước: tạo Anh, Văn rồi Toán để hiện Toán – Văn – Anh
  for (const slug of ['tieng-anh-thcs', 'ngu-van-thcs', 'toan-thcs'])
    await seedCourse(load(slug), gv.id, hv.id);

  // Lộ trình gom mọi khóa trong index.json
  const path = await prisma.learningPath.upsert({
    where: { slug: index.path.slug },
    update: { title: index.path.title, description: index.path.description },
    create: { ...index.path, createdById: gv.id, published: true },
  });
  await prisma.$transaction([
    prisma.learningPathCourse.deleteMany({ where: { pathId: path.id } }),
    prisma.learningPathCourse.createMany({
      data: courseIds.map((courseId, position) => ({
        pathId: path.id,
        courseId,
        position,
      })),
    }),
  ]);
  console.log(`Lộ trình: /paths/${index.path.slug} (${courseIds.length} khóa)`);
  await fillChapterQuestions(prisma);
  // Khóa mẫu mở sẵn thì coi như đã duyệt, cùng luật với migration 20261226130000
  await prisma.course.updateMany({
    where: { published: true, reviewStatus: 'DRAFT', revisionOfId: null },
    data: { reviewStatus: 'APPROVED' },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
