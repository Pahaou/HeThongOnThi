import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../auth/auth.types';
import {
  Difficulty,
  PracticeMode,
  Prisma,
  QuestionStatus,
  QuestionType,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StreakService } from '../streak/streak.service';
import { AdaptiveAnswerDto } from './dto/practice.dto';
import { isAnswerCorrect } from './grading';
import {
  estimateTheta,
  type Item,
  LABEL_B,
  nextItem,
  predictScore,
  shouldStop,
  type ThetaEstimate,
  type TopicAnswer,
  weakTopics,
} from './irt';
import { assertLearner } from './learner-access';
import { RECENT_ANSWERS } from './mastery';
import { optionOrders } from './question-pool';

/** Ngân hàng chung cần ít nhất ngần này câu ACTIVE mới làm bài được (tối đa 20 câu mỗi bài) */
export const MIN_ADAPTIVE_BANK = 20;
const HOUR_MS = 60 * 60 * 1000;

/** Kết quả lưu trong practice_attempts.spec */
export interface AdaptiveResult {
  theta: number;
  se: number;
  predicted: number;
  low: number;
  high: number;
  weakTopics: { topicId: string; name: string; pointsLost: number }[];
}

const modelB = (q: {
  difficulty: Difficulty;
  calibration: { difficultyB: number } | null;
}) => q.calibration?.difficultyB ?? LABEL_B[q.difficulty];

const CALIBRATION = { select: { difficultyB: true } } as const;

const ATTEMPT_ANSWERS = {
  answers: {
    orderBy: { position: 'asc' },
    include: {
      question: {
        select: {
          type: true,
          topicId: true,
          difficulty: true,
          calibration: CALIBRATION,
          options: { select: { id: true, isCorrect: true } },
        },
      },
    },
  },
} satisfies Prisma.PracticeAttemptInclude;

type AttemptWithAnswers = Prisma.PracticeAttemptGetPayload<{
  include: typeof ATTEMPT_ANSWERS;
}>;

type Tx = Prisma.TransactionClient;

@Injectable()
export class AdaptiveService {
  private readonly cooldownHours: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
    private readonly streaks: StreakService,
  ) {
    this.cooldownHours = Number(config.get('ADAPTIVE_COOLDOWN_HOURS') ?? 24);
  }

  private get cooldownMs() {
    return this.cooldownHours * HOUR_MS;
  }

  /** Bắt đầu bài, hoặc trả lại câu đang chờ của bài dở. */
  async start(user: JwtPayload, courseId: string) {
    await assertLearner(this.prisma, user, courseId);
    const where = {
      userId: user.sub,
      courseId,
      mode: PracticeMode.ADAPTIVE,
    };
    const open = await this.prisma.practiceAttempt.findFirst({
      where: { ...where, submittedAt: null },
      select: { id: true },
    });
    if (open) {
      const resumed = await this.resume(open.id, user.sub);
      // null: bài dở vừa đủ điều kiện dừng và được chấm xong, xét như đã làm
      if (resumed) return resumed;
    }

    const last = await this.prisma.practiceAttempt.findFirst({
      where,
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true },
    });
    const retryAt = last && last.startedAt.getTime() + this.cooldownMs;
    if (retryAt && retryAt > Date.now()) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: `Mỗi khóa chỉ được kiểm tra năng lực một lần trong ${this.cooldownHours} giờ`,
          retryAt: new Date(retryAt),
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const bank = await this.loadBank(courseId);
    if (bank.length < MIN_ADAPTIVE_BANK) {
      throw new BadRequestException(
        `Ngân hàng câu hỏi của khóa cần ít nhất ${MIN_ADAPTIVE_BANK} câu để kiểm tra năng lực, hiện có ${bank.length}`,
      );
    }
    const first = nextItem(0, bank, new Set(), new Map(), Math.random)!;
    const orders = await optionOrders(this.prisma, [first.id]);
    let attemptId: string;
    try {
      ({ id: attemptId } = await this.prisma.practiceAttempt.create({
        data: {
          ...where,
          title: 'Kiểm tra năng lực',
          totalCount: 1,
          answers: {
            create: {
              questionId: first.id,
              position: 0,
              optionOrder: orders.get(first.id) ?? [],
            },
          },
        },
        select: { id: true },
      }));
    } catch (e) {
      // Chỉ mục practice_attempts_one_open_adaptive: request khác vừa tạo bài, dùng bài đó
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2002'
      ) {
        throw e;
      }
      ({ id: attemptId } = await this.prisma.practiceAttempt.findFirstOrThrow({
        where: { ...where, submittedAt: null },
        select: { id: true },
      }));
    }
    return { attemptId, ...(await this.pending(attemptId)) };
  }

  /** Chấm câu đang chờ, tính lại năng lực từ DB rồi đưa câu tiếp hoặc kết thúc. */
  async answer(user: JwtPayload, attemptId: string, dto: AdaptiveAnswerDto) {
    const attempt = await this.prisma.practiceAttempt.findUnique({
      where: { id: attemptId },
      include: ATTEMPT_ANSWERS,
    });
    if (
      !attempt ||
      attempt.userId !== user.sub ||
      attempt.mode !== PracticeMode.ADAPTIVE
    ) {
      throw new NotFoundException('Không tìm thấy bài kiểm tra');
    }
    if (attempt.submittedAt) {
      throw new ConflictException('Bài kiểm tra đã kết thúc');
    }
    const pending = attempt.answers.find((a) => !a.answeredAt);
    if (!pending || pending.questionId !== dto.questionId) {
      throw new ConflictException('Câu này không phải câu đang chờ trả lời');
    }
    const { question } = pending;
    const optionIds = new Set(question.options.map((o) => o.id));
    if (dto.selectedOptionIds.some((id) => !optionIds.has(id))) {
      throw new BadRequestException('Phương án không thuộc câu hỏi này');
    }
    if (dto.selectedOptionIds.length === 0) {
      throw new BadRequestException('Chọn ít nhất một phương án');
    }
    if (
      question.type !== QuestionType.MULTIPLE &&
      dto.selectedOptionIds.length > 1
    ) {
      throw new BadRequestException('Câu này chỉ chọn một phương án');
    }
    const isCorrect = isAnswerCorrect(
      dto.selectedOptionIds,
      question.options.filter((o) => o.isCorrect).map((o) => o.id),
    );
    pending.isCorrect = isCorrect;
    const step = await this.advance(attempt, user.sub, async (tx) => {
      // Điều kiện answeredAt = null: hai request đồng thời chỉ một cái được chấm
      const { count } = await tx.practiceAnswer.updateMany({
        where: { attemptId, questionId: dto.questionId, answeredAt: null },
        data: {
          selectedOptionIds: dto.selectedOptionIds,
          isCorrect,
          answeredAt: new Date(),
        },
      });
      if (count === 0) throw new ConflictException('Câu này đã trả lời');
    });
    return step.done
      ? step
      : { done: false as const, ...(await this.pending(attemptId)) };
  }

  /** Kết quả gần nhất, điểm cao nhất và lúc được làm bài tiếp ở một khóa. */
  async latest(user: JwtPayload, courseId: string) {
    await assertLearner(this.prisma, user, courseId);
    const attempts = await this.prisma.practiceAttempt.findMany({
      where: { userId: user.sub, courseId, mode: PracticeMode.ADAPTIVE },
      orderBy: { startedAt: 'desc' },
      select: {
        id: true,
        startedAt: true,
        submittedAt: true,
        score: true,
        spec: true,
      },
    });
    const done = attempts.filter((a) => a.submittedAt);
    const latest = done[0];
    const retryAt = attempts[0]
      ? attempts[0].startedAt.getTime() + this.cooldownMs
      : 0;
    return {
      latest: latest
        ? {
            attemptId: latest.id,
            submittedAt: latest.submittedAt,
            ...(latest.spec as unknown as AdaptiveResult),
          }
        : null,
      bestScore: done.length
        ? Math.max(...done.map((a) => a.score ?? 0))
        : null,
      inProgressId: attempts.find((a) => !a.submittedAt)?.id ?? null,
      nextAllowedAt: retryAt > Date.now() ? new Date(retryAt) : null,
    };
  }

  // ---------- Nội bộ ----------

  /** Câu ACTIVE của ngân hàng chung (câu cá nhân có status PERSONAL nên không lọt vào). */
  private async loadBank(courseId: string): Promise<Item[]> {
    const rows = await this.prisma.question.findMany({
      where: { courseId, status: QuestionStatus.ACTIVE, ownerId: null },
      select: {
        id: true,
        topicId: true,
        difficulty: true,
        calibration: CALIBRATION,
      },
    });
    return rows.map((q) => ({ id: q.id, topicId: q.topicId, b: modelB(q) }));
  }

  /**
   * Câu đang chờ của bài dở. Bài đã chấm hết mà chưa có câu tiếp (dữ liệu cũ, hoặc lỗi
   * trước khi có giao dịch) thì làm tiếp như vừa trả lời. null: bài vừa được kết thúc.
   */
  private async resume(attemptId: string, userId: string) {
    const attempt = await this.prisma.practiceAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: ATTEMPT_ANSWERS,
    });
    if (attempt.submittedAt) return null;
    if (!attempt.answers.some((a) => !a.answeredAt)) {
      try {
        if ((await this.advance(attempt, userId)).done) return null;
      } catch (e) {
        if (!(e instanceof ConflictException)) throw e;
        // Request khác vừa giao câu tiếp hoặc kết thúc bài
        const now = await this.prisma.practiceAttempt.findUniqueOrThrow({
          where: { id: attemptId },
          select: { submittedAt: true },
        });
        if (now.submittedAt) return null;
      }
    }
    return { attemptId, ...(await this.pending(attemptId)) };
  }

  /**
   * Tính năng lực từ các câu đã chấm của bài, rồi trong một giao dịch: chạy `grade` (ghi
   * câu vừa trả lời, nếu có) và tạo câu tiếp hoặc kết thúc bài. Lỗi giữa chừng thì
   * không ghi gì, học viên trả lời lại được.
   */
  private async advance(
    attempt: AttemptWithAnswers,
    userId: string,
    grade?: (tx: Tx) => Promise<void>,
  ) {
    const answers: TopicAnswer[] = attempt.answers.map((a) => ({
      b: modelB(a.question),
      topicId: a.question.topicId,
      correct: a.isCorrect === true,
    }));
    const est = estimateTheta(answers);
    const bank = await this.loadBank(attempt.courseId);
    const next = shouldStop(answers.length, est.se)
      ? null
      : nextItem(
          est.theta,
          bank,
          new Set(attempt.answers.map((a) => a.questionId)),
          countBy(answers.map((a) => a.topicId)),
          Math.random,
        );
    if (!next) {
      const { data, result } = await this.finish(
        attempt.id,
        userId,
        attempt.courseId,
        answers,
        est,
        bank,
      );
      await this.prisma.$transaction(async (tx) => {
        await grade?.(tx);
        const { count } = await tx.practiceAttempt.updateMany({
          where: { id: attempt.id, submittedAt: null },
          data,
        });
        if (count === 0)
          throw new ConflictException('Bài kiểm tra đã kết thúc');
      });
      await this.streaks.record(userId);
      return { done: true as const, result };
    }
    const orders = await optionOrders(this.prisma, [next.id]);
    const n = answers.length;
    await this.prisma.$transaction(async (tx) => {
      await grade?.(tx);
      // totalCount = số câu đã giao: request khác vừa giao câu tiếp thì dừng
      const { count } = await tx.practiceAttempt.updateMany({
        where: { id: attempt.id, submittedAt: null, totalCount: n },
        data: { totalCount: n + 1 },
      });
      if (count === 0) {
        throw new ConflictException('Bài kiểm tra vừa thay đổi, hãy tải lại');
      }
      await tx.practiceAnswer.create({
        data: {
          attemptId: attempt.id,
          questionId: next.id,
          position: n,
          optionOrder: orders.get(next.id) ?? [],
        },
      });
    });
    return { done: false as const };
  }

  /** Câu đang chờ trả lời, không kèm đáp án. */
  private async pending(attemptId: string) {
    const a = await this.prisma.practiceAnswer.findFirstOrThrow({
      where: { attemptId, answeredAt: null },
      include: {
        question: {
          select: {
            id: true,
            type: true,
            difficulty: true,
            content: true,
            topic: { select: { id: true, name: true } },
            options: { select: { id: true, content: true } },
          },
        },
      },
    });
    const byId = new Map(a.question.options.map((o) => [o.id, o]));
    return {
      index: a.position + 1,
      question: {
        questionId: a.question.id,
        type: a.question.type,
        difficulty: a.question.difficulty,
        content: a.question.content,
        topic: a.question.topic,
        options: a.optionOrder
          .filter((id) => byId.has(id))
          .map((id) => ({ id, content: byId.get(id)!.content })),
      },
    };
  }

  /** Kết quả cuối bài (chỉ đọc DB); advance() ghi trong giao dịch. */
  private async finish(
    attemptId: string,
    userId: string,
    courseId: string,
    answers: TopicAnswer[],
    est: ThetaEstimate,
    bank: Item[],
  ) {
    const pred = predictScore(
      est,
      bank.map((q) => q.b),
    );
    const bankB = new Map(bank.map((q) => [q.id, q.b]));
    // Chủ đề yếu: câu trong bài cộng RECENT_ANSWERS câu gần nhất mỗi chủ đề ở các lần ôn khác
    const recent = await this.prisma.$queryRaw<
      { question_id: string; topic_id: string; is_correct: boolean }[]
    >`
      SELECT question_id, topic_id, is_correct FROM (
        SELECT pa.question_id, q.topic_id, pa.is_correct,
               row_number() OVER (
                 PARTITION BY q.topic_id ORDER BY pa.answered_at DESC
               ) AS rn
        FROM practice_answers pa
        JOIN practice_attempts a ON a.id = pa.attempt_id
        JOIN questions q ON q.id = pa.question_id
        WHERE a.user_id = ${userId}::uuid
          AND a.course_id = ${courseId}::uuid
          AND a.id <> ${attemptId}::uuid
          AND pa.answered_at IS NOT NULL
          AND pa.is_correct IS NOT NULL
          AND q.owner_id IS NULL
      ) t
      WHERE rn <= ${RECENT_ANSWERS}`;
    const evidence = [
      ...answers,
      ...recent
        .filter((r) => bankB.has(r.question_id))
        .map((r) => ({
          b: bankB.get(r.question_id)!,
          topicId: r.topic_id,
          correct: r.is_correct,
        })),
    ];
    const topicBs = new Map<string, number[]>();
    for (const q of bank) {
      if (!topicBs.has(q.topicId)) topicBs.set(q.topicId, []);
      topicBs.get(q.topicId)!.push(q.b);
    }
    const weak = weakTopics(
      est.theta,
      [...topicBs].map(([topicId, bs]) => ({ topicId, bs })),
      evidence,
    );
    const names = new Map(
      (
        await this.prisma.topic.findMany({
          where: { id: { in: weak.map((w) => w.topicId) } },
          select: { id: true, name: true },
        })
      ).map((t) => [t.id, t.name]),
    );
    const result: AdaptiveResult = {
      theta: Math.round(est.theta * 1000) / 1000,
      se: Math.round(est.se * 1000) / 1000,
      predicted: pred.score,
      low: pred.low,
      high: pred.high,
      weakTopics: weak.map((w) => ({ ...w, name: names.get(w.topicId) ?? '' })),
    };
    const correct = answers.filter((a) => a.correct).length;
    return {
      data: {
        submittedAt: new Date(),
        score: pred.score,
        correctCount: correct,
        totalCount: answers.length,
        spec: { ...result },
      },
      result: { attemptId, answered: answers.length, correct, ...result },
    };
  }
}

function countBy(keys: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
}
