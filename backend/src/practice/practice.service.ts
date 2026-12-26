import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { JwtPayload } from '../auth/auth.types';
import { canManageCourse, CHAPTER_CHECK_COUNT } from '../courses/course-access';
import {
  Difficulty,
  NotificationType,
  PracticeMode,
  Prisma,
  QuestionStatus,
  QuestionType,
} from '../generated/prisma/client';
import {
  NotificationsService,
  type Notice,
} from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  StartMockDto,
  StartTopicPracticeDto,
  StartWrongPracticeDto,
} from './dto/practice.dto';
import {
  buildPaper,
  isAnswerCorrect,
  pickRandom,
  score10,
  shuffle,
} from './grading';
import { assertLearner, openTestQuestionIds } from './learner-access';
import { loadPools, optionOrders, poolKey } from './question-pool';
import { StreakService } from '../streak/streak.service';
import { StatsService } from './stats.service';

// Cho phép trễ vài giây so với hạn nộp để bù độ trễ mạng
const DEADLINE_GRACE_MS = 5_000;

export const AI_EXPLANATION_QUEUE = 'ai-explanations';
export interface PrewarmJob {
  userId: string;
  questionIds: string[];
}

/** Chỉ lưu lựa chọn, chấm và lộ đáp án khi nộp. */
const gradedOnSubmit = (mode: PracticeMode) =>
  mode === PracticeMode.MOCK ||
  mode === PracticeMode.CHAPTER_CHECK ||
  mode === PracticeMode.FINAL_TEST;

const DIFFICULTY_TEXT: Record<Difficulty, string> = {
  EASY: 'dễ',
  MEDIUM: 'trung bình',
  HARD: 'khó',
};

const ATTEMPT_INCLUDE = {
  course: { select: { id: true, slug: true, title: true } },
  chapter: { select: { id: true, title: true } },
  answers: {
    orderBy: { position: 'asc' },
    include: {
      question: {
        select: {
          id: true,
          type: true,
          difficulty: true,
          content: true,
          ownerId: true,
          topic: { select: { id: true, name: true } },
          options: { select: { id: true, content: true, isCorrect: true } },
        },
      },
    },
  },
} satisfies Prisma.PracticeAttemptInclude;

type AttemptWithAnswers = Prisma.PracticeAttemptGetPayload<{
  include: typeof ATTEMPT_INCLUDE;
}>;

@Injectable()
export class PracticeService {
  private readonly logger = new Logger(PracticeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: StatsService,
    private readonly streaks: StreakService,
    private readonly notifications: NotificationsService,
    @InjectQueue(AI_EXPLANATION_QUEUE)
    private readonly explanationQueue: Queue<PrewarmJob>,
  ) {}

  /** Những gì học viên chọn được để ôn: chủ đề (số câu theo độ khó) và đề thi thử đã công bố. */
  async options(user: JwtPayload, courseId: string) {
    await this.assertLearner(user, courseId);
    const [topics, pools, blueprints] = await Promise.all([
      this.prisma.topic.findMany({
        where: { courseId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
      loadPools(this.prisma, courseId),
      this.prisma.examBlueprint.findMany({
        where: { courseId, published: true },
        orderBy: { createdAt: 'desc' },
        include: { rules: { select: { count: true } } },
      }),
    ]);
    const count = (topicId: string, d: Difficulty) =>
      pools.get(poolKey(topicId, d))?.length ?? 0;
    return {
      topics: topics
        .map((t) => ({
          ...t,
          counts: {
            EASY: count(t.id, Difficulty.EASY),
            MEDIUM: count(t.id, Difficulty.MEDIUM),
            HARD: count(t.id, Difficulty.HARD),
          },
        }))
        .filter((t) => t.counts.EASY + t.counts.MEDIUM + t.counts.HARD > 0),
      blueprints: blueprints.map(({ rules, ...b }) => ({
        id: b.id,
        title: b.title,
        durationSec: b.durationSec,
        totalQuestions: rules.reduce((s, r) => s + r.count, 0),
      })),
    };
  }

  async startTopic(user: JwtPayload, dto: StartTopicPracticeDto) {
    await this.assertLearner(user, dto.courseId);
    const topics = dto.topicIds?.length
      ? await this.prisma.topic.findMany({
          where: { id: { in: dto.topicIds }, courseId: dto.courseId },
          select: { id: true, name: true },
        })
      : null;
    if (topics && topics.length !== dto.topicIds!.length) {
      throw new BadRequestException('Có chủ đề không thuộc khóa học này');
    }
    const lesson = dto.lessonId
      ? await this.prisma.lesson.findFirst({
          where: { id: dto.lessonId, chapter: { courseId: dto.courseId } },
          select: { id: true, title: true },
        })
      : null;
    if (dto.lessonId && !lesson) {
      throw new BadRequestException('Bài học không thuộc khóa học này');
    }

    const pool = await this.prisma.question.findMany({
      where: {
        courseId: dto.courseId,
        status: QuestionStatus.ACTIVE,
        topicId: topics ? { in: topics.map((t) => t.id) } : undefined,
        lessonId: lesson?.id,
        difficulty: dto.difficulty,
      },
      select: { id: true },
    });
    if (pool.length === 0) {
      throw new BadRequestException('Chưa có câu hỏi nào phù hợp để ôn tập');
    }
    const questionIds = pickRandom(
      pool.map((q) => q.id),
      dto.count,
    );
    const title = lesson
      ? `Ôn tập bài: ${lesson.title}`
      : topics
        ? `Ôn tập: ${topics.map((t) => t.name).join(', ')}`
        : 'Ôn tập: tất cả chủ đề';
    const id = await this.createAttempt(user.sub, dto.courseId, questionIds, {
      mode: PracticeMode.TOPIC,
      title,
    });
    return this.view(user, id);
  }

  /** Bài ôn theo điểm yếu với danh sách câu đã chọn sẵn (module AI chọn câu). */
  async startWeakness(
    user: JwtPayload,
    courseId: string,
    questionIds: string[],
  ) {
    await this.assertLearner(user, courseId);
    if (questionIds.length === 0) {
      throw new BadRequestException(
        'Chưa có câu nào phù hợp để ôn theo điểm yếu',
      );
    }
    const id = await this.createAttempt(user.sub, courseId, questionIds, {
      mode: PracticeMode.WEAKNESS,
      title: 'Ôn theo điểm yếu',
    });
    return this.view(user, id);
  }

  /**
   * Ôn bộ câu cá nhân (GĐ7): chỉ chủ sở hữu, chỉ câu PERSONAL của bộ đó.
   * Không tính giờ, chấm từng câu như ôn tập theo chủ đề.
   */
  async startPersonal(user: JwtPayload, setId: string) {
    const set = await this.prisma.questionSet.findFirst({
      where: { id: setId, ownerId: user.sub },
      include: {
        questions: {
          where: { ownerId: user.sub, status: QuestionStatus.PERSONAL },
          select: { id: true },
        },
      },
    });
    if (!set) throw new NotFoundException('Không tìm thấy bộ câu');
    await this.assertLearner(user, set.courseId);
    if (set.questions.length === 0) {
      throw new BadRequestException('Bộ câu không còn câu nào');
    }
    const id = await this.createAttempt(
      user.sub,
      set.courseId,
      shuffle(set.questions.map((q) => q.id)),
      {
        mode: PracticeMode.PERSONAL,
        title: `Bộ câu của tôi: ${set.title}`,
        setId,
      },
    );
    return this.view(user, id);
  }

  /**
   * Thi thử theo ma trận do server dựng (đề AI cấu hình, đề theo điểm yếu).
   * Chọn câu bằng đúng thuật toán thi thử; thiếu câu thì báo thiếu ô nào.
   * includePersonal: thêm câu cá nhân của chính người học vào kho chọn.
   */
  async startCustomMock(
    user: JwtPayload,
    courseId: string,
    paper: {
      title: string;
      durationSec: number;
      rules: { topicId: string; difficulty: Difficulty; count: number }[];
      includePersonal: boolean;
      spec: Prisma.InputJsonValue;
    },
  ) {
    await this.assertLearner(user, courseId);
    const pools = await loadPools(this.prisma, courseId);
    if (paper.includePersonal) {
      const own = await this.prisma.question.findMany({
        where: { courseId, ownerId: user.sub, status: QuestionStatus.PERSONAL },
        select: { id: true, topicId: true, difficulty: true },
      });
      for (const q of own) {
        const key = poolKey(q.topicId, q.difficulty);
        pools.set(key, [...(pools.get(key) ?? []), q.id]);
      }
    }
    const built = buildPaper(
      paper.rules,
      (r) => pools.get(poolKey(r.topicId, r.difficulty)) ?? [],
    );
    if (!built.ok) {
      const topics = new Map(
        (
          await this.prisma.topic.findMany({
            where: { id: { in: built.shortages.map((s) => s.topicId) } },
            select: { id: true, name: true },
          })
        ).map((t) => [t.id, t.name]),
      );
      throw new BadRequestException(
        'Kho câu hỏi chưa đủ cho đề này: ' +
          built.shortages
            .map(
              (s) =>
                `${topics.get(s.topicId)} (${DIFFICULTY_TEXT[s.difficulty as Difficulty]}) cần ${s.count}, có ${s.available}`,
            )
            .join('; '),
      );
    }
    const id = await this.createAttempt(user.sub, courseId, built.questionIds, {
      mode: PracticeMode.MOCK,
      title: paper.title,
      deadlineAt: new Date(Date.now() + paper.durationSec * 1000),
      spec: paper.spec,
    });
    return this.view(user, id);
  }

  /** Ôn lại các câu từng làm sai mà chưa làm đúng lại. */
  async startWrong(user: JwtPayload, dto: StartWrongPracticeDto) {
    await this.assertLearner(user, dto.courseId);
    const ids = await this.stats.unresolvedWrongIds(user.sub, dto.courseId);
    if (ids.length === 0) {
      throw new BadRequestException('Bạn không còn câu sai nào cần ôn lại');
    }
    const id = await this.createAttempt(
      user.sub,
      dto.courseId,
      pickRandom(ids, dto.count),
      { mode: PracticeMode.TOPIC, title: 'Ôn lại câu sai' },
    );
    return this.view(user, id);
  }

  /**
   * Kiểm tra chương: đúng 10 câu cố định giảng viên đã chọn, chỉ mở khi đã học xong mọi bài.
   * Làm lại vẫn 10 câu đó, chỉ đảo thứ tự. Bài đang dở thì trả lại đúng bài đó.
   */
  async startChapterCheck(user: JwtPayload, chapterId: string) {
    const chapter = await this.prisma.chapter.findUnique({
      where: { id: chapterId },
    });
    if (!chapter) throw new NotFoundException('Không tìm thấy chương');
    await this.assertLearner(user, chapter.courseId);
    await this.assertChapterLearned(user.sub, chapter);

    const open = await this.prisma.practiceAttempt.findFirst({
      where: { userId: user.sub, chapterId, submittedAt: null },
      select: { id: true },
    });
    if (open) return this.view(user, open.id);

    const fixed = await this.prisma.chapterQuestion.findMany({
      where: { chapterId, question: { status: QuestionStatus.ACTIVE } },
      select: { questionId: true },
    });
    if (fixed.length !== CHAPTER_CHECK_COUNT) {
      throw new BadRequestException(
        `Chương cần đúng ${CHAPTER_CHECK_COUNT} câu kiểm tra, hiện có ${fixed.length}`,
      );
    }
    return this.openTest(
      user,
      chapter.courseId,
      fixed.map((q) => q.questionId),
      {
        mode: PracticeMode.CHAPTER_CHECK,
        title: `Kiểm tra chương: ${chapter.title}`,
        chapterId,
      },
    );
  }

  /** Bài test cuối khóa: gom mọi câu cố định của các chương, mở khi đã hoàn thành hết các chương. */
  async startFinalTest(user: JwtPayload, courseId: string) {
    await this.assertLearner(user, courseId);
    const open = await this.prisma.practiceAttempt.findFirst({
      where: {
        userId: user.sub,
        courseId,
        mode: PracticeMode.FINAL_TEST,
        submittedAt: null,
      },
      select: { id: true },
    });
    if (open) return this.view(user, open.id);

    const [chapters, done] = await Promise.all([
      this.prisma.chapter.findMany({
        where: { courseId },
        select: { id: true, fixedQuestions: { select: { questionId: true } } },
      }),
      this.prisma.chapterProgress.findMany({
        where: { enrollment: { userId: user.sub, courseId } },
        select: { chapterId: true },
      }),
    ]);
    const completed = new Set(done.map((d) => d.chapterId));
    const left = chapters.filter((c) => !completed.has(c.id)).length;
    if (chapters.length === 0 || left > 0) {
      throw new ConflictException(
        `Bạn cần hoàn thành tất cả các chương trước (còn ${left} chương)`,
      );
    }
    const ids = new Set(
      chapters.flatMap((c) => c.fixedQuestions.map((q) => q.questionId)),
    );
    if (ids.size === 0) {
      throw new BadRequestException('Khóa học chưa có câu kiểm tra nào');
    }
    return this.openTest(user, courseId, [...ids], {
      mode: PracticeMode.FINAL_TEST,
      title: 'Bài test cuối khóa',
    });
  }

  /** Tạo bài với câu đã đảo thứ tự; hai request cùng lúc thì chỉ mục duy nhất giữ lại một bài. */
  private async openTest(
    user: JwtPayload,
    courseId: string,
    questionIds: string[],
    data: { mode: PracticeMode; title: string; chapterId?: string },
  ) {
    try {
      const id = await this.createAttempt(
        user.sub,
        courseId,
        shuffle(questionIds),
        data,
      );
      return await this.view(user, id);
    } catch (e) {
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2002'
      ) {
        throw e;
      }
      const open = await this.prisma.practiceAttempt.findFirst({
        where: {
          userId: user.sub,
          courseId,
          mode: data.mode,
          chapterId: data.chapterId ?? null,
          submittedAt: null,
        },
        select: { id: true },
      });
      if (!open) throw e;
      return this.view(user, open.id);
    }
  }

  async startMock(user: JwtPayload, dto: StartMockDto) {
    const blueprint = await this.prisma.examBlueprint.findUnique({
      where: { id: dto.blueprintId },
      include: { rules: true, course: true },
    });
    if (
      !blueprint ||
      (!blueprint.published && !canManageCourse(blueprint.course, user))
    ) {
      throw new NotFoundException('Không tìm thấy đề thi thử');
    }
    await this.assertLearner(user, blueprint.courseId);

    const pools = await loadPools(this.prisma, blueprint.courseId);
    const paper = buildPaper(
      blueprint.rules,
      (r) => pools.get(poolKey(r.topicId, r.difficulty)) ?? [],
    );
    if (!paper.ok) {
      throw new BadRequestException(
        'Kho câu hỏi hiện không đủ để sinh đề này, hãy báo giảng viên',
      );
    }
    const id = await this.createAttempt(
      user.sub,
      blueprint.courseId,
      paper.questionIds,
      {
        mode: PracticeMode.MOCK,
        title: blueprint.title,
        blueprintId: blueprint.id,
        deadlineAt: new Date(Date.now() + blueprint.durationSec * 1000),
      },
    );
    return this.view(user, id);
  }

  async view(user: JwtPayload, attemptId: string) {
    let attempt = await this.loadOwn(user, attemptId);
    if (this.isExpired(attempt)) attempt = await this.grade(attempt);
    return this.present(attempt);
  }

  /**
   * Ôn tập: chấm ngay và trả về đáp án, mỗi câu trả lời một lần.
   * Thi thử, kiểm tra chương, test cuối khóa: chỉ lưu lựa chọn (đổi được tới khi nộp), không tiết lộ đúng sai.
   */
  async answer(
    user: JwtPayload,
    attemptId: string,
    questionId: string,
    selectedOptionIds: string[],
  ) {
    const attempt = await this.loadOwn(user, attemptId);
    this.rejectAdaptive(attempt);
    if (attempt.submittedAt) throw new ConflictException('Bài đã nộp');
    if (this.isExpired(attempt)) {
      await this.grade(attempt);
      throw new ConflictException('Đã hết giờ làm bài, bài đã được nộp');
    }

    const answer = attempt.answers.find((a) => a.questionId === questionId);
    if (!answer) throw new NotFoundException('Câu hỏi không có trong bài này');
    const { question } = answer;
    const optionIds = new Set(question.options.map((o) => o.id));
    if (selectedOptionIds.some((id) => !optionIds.has(id))) {
      throw new BadRequestException('Phương án không thuộc câu hỏi này');
    }
    if (
      question.type !== QuestionType.MULTIPLE &&
      selectedOptionIds.length > 1
    ) {
      throw new BadRequestException('Câu này chỉ chọn một phương án');
    }
    const key = { attemptId_questionId: { attemptId, questionId } };

    if (gradedOnSubmit(attempt.mode)) {
      await this.prisma.practiceAnswer.update({
        where: key,
        data: { selectedOptionIds, answeredAt: new Date() },
      });
      return { saved: true };
    }

    if (answer.answeredAt) throw new ConflictException('Câu này đã trả lời');
    if (selectedOptionIds.length === 0) {
      throw new BadRequestException('Chọn ít nhất một phương án');
    }
    if ((await openTestQuestionIds(this.prisma, user.sub)).has(questionId)) {
      throw new ConflictException(
        'Câu này đang nằm trong bài kiểm tra bạn chưa nộp. Hãy nộp bài đó trước',
      );
    }
    const correctIds = question.options
      .filter((o) => o.isCorrect)
      .map((o) => o.id);
    const isCorrect = isAnswerCorrect(selectedOptionIds, correctIds);
    // Điều kiện answeredAt = null để hai request đồng thời không cùng chấm một câu
    const { count } = await this.prisma.practiceAnswer.updateMany({
      where: { attemptId, questionId, answeredAt: null },
      data: { selectedOptionIds, isCorrect, answeredAt: new Date() },
    });
    if (count === 0) throw new ConflictException('Câu này đã trả lời');
    if (isCorrect) {
      await this.prisma.practiceAttempt.update({
        where: { id: attemptId },
        data: { correctCount: { increment: 1 } },
      });
    }
    return {
      isCorrect,
      correctOptionIds: correctIds,
    };
  }

  /** Nộp bài; gọi lại nhiều lần vẫn trả về cùng kết quả. */
  async submit(user: JwtPayload, attemptId: string) {
    const attempt = await this.loadOwn(user, attemptId);
    this.rejectAdaptive(attempt);
    // Kiểm tra lại lúc nộp: giảng viên có thể vừa thêm bài vào chương
    if (!attempt.submittedAt && attempt.chapter) {
      await this.assertChapterLearned(user.sub, {
        id: attempt.chapter.id,
        courseId: attempt.courseId,
      });
    }
    return this.present(await this.grade(attempt));
  }

  async history(user: JwtPayload, courseId: string) {
    await this.assertLearner(user, courseId);
    return this.prisma.practiceAttempt.findMany({
      where: { userId: user.sub, courseId },
      orderBy: { startedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        mode: true,
        title: true,
        startedAt: true,
        deadlineAt: true,
        submittedAt: true,
        totalCount: true,
        correctCount: true,
        score: true,
      },
    });
  }

  // ---------- Nội bộ ----------

  private async createAttempt(
    userId: string,
    courseId: string,
    questionIds: string[],
    data: {
      mode: PracticeMode;
      title: string;
      blueprintId?: string;
      setId?: string;
      chapterId?: string;
      deadlineAt?: Date;
      spec?: Prisma.InputJsonValue;
    },
  ): Promise<string> {
    const orders = await optionOrders(this.prisma, questionIds);
    const attempt = await this.prisma.practiceAttempt.create({
      data: {
        ...data,
        userId,
        courseId,
        totalCount: questionIds.length,
        answers: {
          create: questionIds.map((questionId, position) => ({
            questionId,
            position,
            optionOrder: orders.get(questionId) ?? [],
          })),
        },
      },
      select: { id: true },
    });
    return attempt.id;
  }

  /**
   * Chấm toàn bài và đánh dấu đã nộp. Chỉ một request "giành" được quyền
   * nộp (điều kiện submittedAt = null), các request sau chỉ đọc kết quả.
   */
  private async grade(
    attempt: AttemptWithAnswers,
  ): Promise<AttemptWithAnswers> {
    if (attempt.submittedAt) return attempt;
    const won = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.practiceAttempt.updateMany({
        where: { id: attempt.id, submittedAt: null },
        data: { submittedAt: new Date() },
      });
      if (count === 0) return false;

      let correct = 0;
      for (const a of attempt.answers) {
        const correctIds = a.question.options
          .filter((o) => o.isCorrect)
          .map((o) => o.id);
        const isCorrect = isAnswerCorrect(a.selectedOptionIds, correctIds);
        if (isCorrect) correct++;
        if (a.isCorrect !== isCorrect) {
          await tx.practiceAnswer.update({
            where: {
              attemptId_questionId: {
                attemptId: attempt.id,
                questionId: a.questionId,
              },
            },
            data: { isCorrect },
          });
        }
      }
      await tx.practiceAttempt.update({
        where: { id: attempt.id },
        data: {
          correctCount: correct,
          score: score10(correct, attempt.totalCount),
        },
      });
      const { userId, courseId, course } = attempt;
      const scored = `Bạn được ${correct}/${attempt.totalCount} câu.`;
      let notice: Omit<Notice, 'userId'> | null = null;
      if (attempt.chapterId && correct === attempt.totalCount) {
        notice = {
          type: NotificationType.PROGRESS,
          title: `Hoàn thành chương: ${attempt.chapter?.title ?? ''}`,
          body: `${scored} Học tiếp chương sau nhé.`,
          link: `/courses/${course.slug}`,
        };
        const key = {
          enrollmentId: (
            await tx.enrollment.findUniqueOrThrow({
              where: {
                userId_courseId: {
                  userId: attempt.userId,
                  courseId: attempt.courseId,
                },
              },
              select: { id: true },
            })
          ).id,
          chapterId: attempt.chapterId,
        };
        // Làm lại sau khi đã hoàn thành thì giữ mốc đầu tiên
        await tx.chapterProgress.upsert({
          where: { enrollmentId_chapterId: key },
          create: key,
          update: {},
        });
      }
      if (attempt.mode === PracticeMode.FINAL_TEST) {
        const { count } = await tx.enrollment.updateMany({
          where: { userId, courseId, completedAt: null },
          data: { completedAt: new Date() },
        });
        if (count) {
          notice = {
            type: NotificationType.PROGRESS,
            title: `Hoàn thành khóa học: ${course.title}`,
            body: `${scored} Chúc mừng bạn!`,
            link: `/practice/${attempt.id}`,
          };
        }
      }
      if (
        !notice &&
        (attempt.mode === PracticeMode.FINAL_TEST ||
          attempt.mode === PracticeMode.MOCK)
      ) {
        notice = {
          type: NotificationType.EXAM_RESULT,
          title: `Kết quả: ${attempt.title}`,
          body: scored,
          link: `/practice/${attempt.id}`,
        };
      }
      if (notice) await this.notifications.send([{ ...notice, userId }], tx);
      return true;
    });
    const graded = await this.loadOwnById(attempt.id);
    if (won) {
      this.prewarmExplanations(graded);
      await this.recordStreak(attempt);
    }
    return graded;
  }

  /** Nộp bài trắng không tính. Bài quá giờ do hệ thống nộp: tính ngày trả lời cuối. */
  private async recordStreak(attempt: AttemptWithAnswers) {
    const times = attempt.answers.flatMap((a) =>
      a.answeredAt && a.selectedOptionIds.length
        ? [a.answeredAt.getTime()]
        : [],
    );
    if (times.length === 0) return;
    await this.streaks.record(
      attempt.userId,
      this.isExpired(attempt) ? new Date(Math.max(...times)) : new Date(),
    );
  }

  /** Xếp hàng sinh sẵn giải thích AI cho câu sai. Không chờ: Redis lỗi thì vẫn nộp bài được. */
  private prewarmExplanations(attempt: AttemptWithAnswers) {
    const questionIds = attempt.answers
      .filter((a) => a.isCorrect === false)
      .map((a) => a.questionId);
    // Kiểm tra chương chưa đạt thì chưa được xem giải thích
    if (questionIds.length === 0 || attempt.mode === PracticeMode.CHAPTER_CHECK)
      return;
    this.explanationQueue
      .add(
        'prewarm',
        { userId: attempt.userId, questionIds },
        // jobId theo lượt làm: một bài không bao giờ xếp hai lần
        { jobId: attempt.id, removeOnComplete: 1000, removeOnFail: 100 },
      )
      .catch((e: Error) =>
        this.logger.warn(`Không xếp hàng sinh sẵn giải thích: ${e.message}`),
      );
  }

  /** Bài kiểm tra năng lực chỉ trả lời qua route riêng và tự kết thúc. */
  private rejectAdaptive(attempt: { mode: PracticeMode }) {
    if (attempt.mode === PracticeMode.ADAPTIVE) {
      throw new ConflictException(
        'Bài kiểm tra năng lực trả lời qua route riêng',
      );
    }
  }

  private isExpired(attempt: {
    deadlineAt: Date | null;
    submittedAt: Date | null;
  }) {
    return (
      !attempt.submittedAt &&
      !!attempt.deadlineAt &&
      Date.now() > attempt.deadlineAt.getTime() + DEADLINE_GRACE_MS
    );
  }

  /** Dữ liệu trả về client; chỉ kèm đáp án đúng cho câu đã được chấm. */
  private async present(attempt: AttemptWithAnswers) {
    const testing = await openTestQuestionIds(this.prisma, attempt.userId);
    const submitted = !!attempt.submittedAt;
    // Thi thử, kiểm tra chương và kiểm tra năng lực chỉ lộ đúng sai sau khi nộp
    const hidden =
      gradedOnSubmit(attempt.mode) || attempt.mode === PracticeMode.ADAPTIVE;
    // Kiểm tra chương chưa đúng hết: chỉ báo câu nào sai, vì làm lại vẫn 10 câu này
    const retake =
      attempt.mode === PracticeMode.CHAPTER_CHECK &&
      attempt.correctCount < attempt.totalCount;
    return {
      id: attempt.id,
      mode: attempt.mode,
      title: attempt.title,
      course: attempt.course,
      chapter: attempt.chapter,
      startedAt: attempt.startedAt,
      deadlineAt: attempt.deadlineAt,
      submittedAt: attempt.submittedAt,
      serverNow: new Date(),
      totalCount: attempt.totalCount,
      correctCount: submitted || !hidden ? attempt.correctCount : null,
      score: attempt.score,
      questions: attempt.answers.map((a) => {
        const q = a.question;
        const revealed = submitted || (!hidden && !!a.answeredAt);
        const byId = new Map(q.options.map((o) => [o.id, o]));
        return {
          questionId: q.id,
          position: a.position,
          type: q.type,
          difficulty: q.difficulty,
          topic: q.topic,
          // Câu cá nhân do AI tạo, chưa ai kiểm duyệt: giao diện gắn nhãn
          personal: q.ownerId !== null,
          content: q.content,
          // Bỏ qua phương án đã bị xóa khỏi câu hỏi sau khi bắt đầu làm
          options: a.optionOrder
            .filter((id) => byId.has(id))
            .map((id) => ({ id, content: byId.get(id)!.content })),
          selectedOptionIds: a.selectedOptionIds,
          answered: !!a.answeredAt,
          ...(revealed && {
            isCorrect: a.isCorrect ?? false,
            ...(!retake &&
              !testing.has(q.id) && {
                correctOptionIds: q.options
                  .filter((o) => o.isCorrect)
                  .map((o) => o.id),
              }),
          }),
        };
      }),
    };
  }

  private async loadOwn(user: JwtPayload, attemptId: string) {
    const attempt = await this.loadOwnById(attemptId).catch(() => null);
    if (!attempt || attempt.userId !== user.sub) {
      throw new NotFoundException('Không tìm thấy bài làm');
    }
    return attempt;
  }

  private loadOwnById(attemptId: string) {
    return this.prisma.practiceAttempt.findUniqueOrThrow({
      where: { id: attemptId },
      include: ATTEMPT_INCLUDE,
    });
  }

  /** Kiểm tra chương cần ghi danh (nơi lưu tiến độ) và đã hoàn thành mọi bài của chương. */
  private async assertChapterLearned(
    userId: string,
    chapter: { id: string; courseId: string },
  ) {
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: chapter.courseId } },
      select: { id: true },
    });
    if (!enrollment) {
      throw new ForbiddenException('Bạn cần ghi danh khóa học để kiểm tra');
    }
    const [total, done] = await Promise.all([
      this.prisma.lesson.count({ where: { chapterId: chapter.id } }),
      this.prisma.lessonProgress.count({
        where: {
          enrollmentId: enrollment.id,
          completedAt: { not: null },
          lesson: { chapterId: chapter.id },
        },
      }),
    ]);
    if (total === 0 || done < total) {
      throw new ConflictException(
        `Bạn cần hoàn thành mọi bài trong chương trước (đã xong ${done}/${total})`,
      );
    }
  }

  private assertLearner(user: JwtPayload, courseId: string) {
    return assertLearner(this.prisma, user, courseId);
  }
}
