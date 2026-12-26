import { Injectable } from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import {
  Difficulty,
  PracticeMode,
  Prisma,
  QuestionStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ANSWERS_SHOWN_SQL,
  assertLearner,
  openTestQuestionIds,
  REVEALED_ATTEMPT_SQL,
} from './learner-access';
import { accuracy, masteryLevel, RECENT_ANSWERS } from './mastery';

interface TopicRow {
  topic_id: string;
  difficulty: Difficulty;
  answered: bigint;
  correct: bigint;
  /** Phần nằm trong RECENT_ANSWERS câu gần nhất của chủ đề */
  recent_answered: bigint;
  recent_correct: bigint;
}

interface WrongRow {
  question_id: string;
  wrong_count: bigint;
  answered: bigint;
  last_wrong_at: Date;
  last_correct: boolean;
}

@Injectable()
export class StatsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Năng lực của học viên trong một khóa, tính từ mọi câu đã được chấm
   * (ôn tập: câu đã trả lời; thi thử: mọi câu sau khi nộp, bỏ trống tính sai).
   * Số liệu từng chủ đề chỉ xét RECENT_ANSWERS câu gần nhất; tổng và theo độ
   * khó tính toàn bộ lịch sử.
   */
  async overview(user: JwtPayload, courseId: string) {
    await assertLearner(this.prisma, user, courseId);
    const [rows, topics, mocks] = await Promise.all([
      this.prisma.$queryRaw<TopicRow[]>`
        WITH graded AS (
          SELECT q.topic_id, q.difficulty, pa.is_correct,
                 row_number() OVER (
                   PARTITION BY q.topic_id
                   ORDER BY COALESCE(pa.answered_at, a.submitted_at, a.started_at) DESC,
                            a.id, pa.position
                 ) <= ${RECENT_ANSWERS} AS recent
          FROM practice_answers pa
          JOIN practice_attempts a ON a.id = pa.attempt_id
          JOIN questions q ON q.id = pa.question_id
          WHERE a.user_id = ${user.sub}::uuid
            AND a.course_id = ${courseId}::uuid
            AND pa.is_correct IS NOT NULL
            AND ${REVEALED_ATTEMPT_SQL}
            -- Câu cá nhân (AI tạo, chưa kiểm duyệt) không tính vào năng lực (ADR-006)
            AND q.owner_id IS NULL
        )
        SELECT topic_id, difficulty,
               count(*) AS answered,
               count(*) FILTER (WHERE is_correct) AS correct,
               count(*) FILTER (WHERE recent) AS recent_answered,
               count(*) FILTER (WHERE recent AND is_correct) AS recent_correct
        FROM graded
        GROUP BY topic_id, difficulty`,
      this.prisma.topic.findMany({
        where: { courseId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      this.prisma.practiceAttempt.findMany({
        where: {
          userId: user.sub,
          courseId,
          mode: PracticeMode.MOCK,
          submittedAt: { not: null },
          // Đề có câu cá nhân (chưa kiểm duyệt) không tính vào năng lực (ADR-006).
          // Không dùng NOT: với đề thường spec là NULL, NOT(NULL) cũng loại luôn
          OR: [
            { spec: { equals: Prisma.DbNull } },
            { spec: { path: ['includePersonal'], equals: false } },
          ],
        },
        orderBy: { submittedAt: 'desc' },
        take: 20,
        select: { id: true, title: true, submittedAt: true, score: true },
      }),
    ]);

    const bucket = (answered: number, correct: number) => ({
      answered,
      correct,
      accuracy: accuracy(correct, answered),
      level: masteryLevel(correct, answered),
    });
    const count = (picked: TopicRow[], key: keyof TopicRow) =>
      picked.reduce((s, r) => s + Number(r[key]), 0);
    const overall = (picked: TopicRow[]) =>
      bucket(count(picked, 'answered'), count(picked, 'correct'));

    const byTopic = topics
      .map((t) => {
        const own = rows.filter((r) => r.topic_id === t.id);
        return {
          ...t,
          ...bucket(
            count(own, 'recent_answered'),
            count(own, 'recent_correct'),
          ),
        };
      })
      .filter((t) => t.answered > 0);

    return {
      total: overall(rows),
      byTopic,
      byDifficulty: Object.values(Difficulty).map((difficulty) => ({
        difficulty,
        ...overall(rows.filter((r) => r.difficulty === difficulty)),
      })),
      // Cũ trước, mới sau để vẽ theo thời gian
      mockScores: mocks.reverse(),
    };
  }

  /**
   * Sổ tay câu sai: câu từng làm sai ít nhất một lần, kèm số lần sai và
   * đã khắc phục chưa (lần làm gần nhất đúng). Câu đã được chấm nên trả
   * kèm đáp án đúng.
   */
  async wrongQuestions(
    user: JwtPayload,
    courseId: string,
    includeResolved: boolean,
  ) {
    await assertLearner(this.prisma, user, courseId);
    const rows = await this.wrongRows(user.sub, courseId);
    const shown = includeResolved ? rows : rows.filter((r) => !r.last_correct);
    const questions = await this.prisma.question.findMany({
      where: { id: { in: shown.map((r) => r.question_id) } },
      select: {
        id: true,
        type: true,
        difficulty: true,
        status: true,
        content: true,
        topic: { select: { id: true, name: true } },
        options: {
          orderBy: { position: 'asc' },
          select: { id: true, content: true, isCorrect: true },
        },
      },
    });
    const byId = new Map(questions.map((q) => [q.id, q]));
    return {
      unresolvedCount: rows.filter((r) => !r.last_correct).length,
      resolvedCount: rows.filter((r) => r.last_correct).length,
      items: shown
        .filter((r) => byId.has(r.question_id))
        .map((r) => ({
          question: byId.get(r.question_id)!,
          wrongCount: Number(r.wrong_count),
          answered: Number(r.answered),
          lastWrongAt: r.last_wrong_at,
          resolved: r.last_correct,
        })),
    };
  }

  /** Id các câu sai chưa khắc phục, còn đang dùng trong ngân hàng (để tạo bài ôn lại). */
  async unresolvedWrongIds(
    userId: string,
    courseId: string,
  ): Promise<string[]> {
    const rows = await this.wrongRows(userId, courseId);
    const ids = rows.filter((r) => !r.last_correct).map((r) => r.question_id);
    const active = await this.prisma.question.findMany({
      where: { id: { in: ids }, status: QuestionStatus.ACTIVE },
      select: { id: true },
    });
    const activeIds = new Set(active.map((q) => q.id));
    return ids.filter((id) => activeIds.has(id));
  }

  /** Câu sai nhiều lần và mới sai gần đây xếp trước. */
  private async wrongRows(userId: string, courseId: string) {
    const testing = await openTestQuestionIds(this.prisma, userId);
    const rows = await this.prisma.$queryRaw<WrongRow[]>`
      WITH graded AS (
        SELECT pa.question_id, pa.is_correct,
               COALESCE(pa.answered_at, a.submitted_at, a.started_at) AS at
        FROM practice_answers pa
        JOIN practice_attempts a ON a.id = pa.attempt_id
        JOIN questions q ON q.id = pa.question_id
        WHERE a.user_id = ${userId}::uuid
          AND a.course_id = ${courseId}::uuid
          AND pa.is_correct IS NOT NULL
          AND ${ANSWERS_SHOWN_SQL}
          AND q.owner_id IS NULL
      )
      SELECT question_id,
             count(*) FILTER (WHERE NOT is_correct) AS wrong_count,
             count(*) AS answered,
             max(at) FILTER (WHERE NOT is_correct) AS last_wrong_at,
             (array_agg(is_correct ORDER BY at DESC))[1] AS last_correct
      FROM graded
      GROUP BY question_id
      HAVING count(*) FILTER (WHERE NOT is_correct) > 0
      ORDER BY wrong_count DESC, last_wrong_at DESC`;
    return rows.filter((r) => !testing.has(r.question_id));
  }
}
