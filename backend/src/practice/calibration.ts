import {
  Difficulty,
  Prisma,
  type PrismaClient,
} from '../generated/prisma/client';
import { calibrate, LABEL_B } from './irt';

interface FirstAnswer {
  user_id: string;
  question_id: string;
  course_id: string;
  difficulty: Difficulty;
  is_correct: boolean;
}

/**
 * Hiệu chỉnh độ khó IRT cho câu ngân hàng chung (mọi khóa, hoặc một khóa).
 * Chỉ dùng lần trả lời đầu tiên đã chấm của mỗi (học viên, câu): các lần ôn lại
 * làm câu trông dễ hơn thật. Trả về số câu đã cập nhật.
 */
export async function calibrateQuestions(
  prisma: PrismaClient,
  courseId?: string,
): Promise<number> {
  const rows = await prisma.$queryRaw<FirstAnswer[]>`
    SELECT DISTINCT ON (t.user_id, a.question_id)
      t.user_id, a.question_id, q.course_id, q.difficulty, a.is_correct
    FROM practice_answers a
    JOIN practice_attempts t ON t.id = a.attempt_id
    JOIN questions q ON q.id = a.question_id
    WHERE a.answered_at IS NOT NULL
      AND a.is_correct IS NOT NULL
      AND q.owner_id IS NULL
      ${courseId ? Prisma.sql`AND q.course_id = ${courseId}::uuid` : Prisma.empty}
    ORDER BY t.user_id, a.question_id, a.answered_at`;

  const byCourse = new Map<string, FirstAnswer[]>();
  for (const r of rows) {
    if (!byCourse.has(r.course_id)) byCourse.set(r.course_id, []);
    byCourse.get(r.course_id)!.push(r);
  }

  let updated = 0;
  // Năng lực học viên ước lượng riêng trong từng khóa
  for (const answers of byCourse.values()) {
    const priors = new Map(
      answers.map((r) => [r.question_id, LABEL_B[r.difficulty]]),
    );
    const fitted = calibrate(
      answers.map((r) => ({
        userId: r.user_id,
        itemId: r.question_id,
        correct: r.is_correct,
      })),
      priors,
    );
    const now = new Date();
    await prisma.$transaction(
      [...fitted].map(([questionId, { b, responses }]) =>
        prisma.questionCalibration.upsert({
          where: { questionId },
          create: { questionId, difficultyB: b, responses },
          update: { difficultyB: b, responses, calibratedAt: now },
        }),
      ),
    );
    updated += fitted.size;
  }
  return updated;
}
