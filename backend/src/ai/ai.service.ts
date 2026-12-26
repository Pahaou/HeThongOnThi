import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { canManageCourse } from '../courses/course-access';
import {
  AiCallStatus,
  AiFeature,
  CourseLevel,
  QuestionSource,
  QuestionType,
  QuestionStatus,
  Role,
} from '../generated/prisma/client';
import {
  ANSWERS_SHOWN,
  assertLearner,
  openTestQuestionIds,
  REVEALED_ATTEMPT,
} from '../practice/learner-access';
import { MAX_PAPER_QUESTIONS } from '../practice/dto/practice.dto';
import { loadPools, poolKey } from '../practice/question-pool';
import { PracticeService } from '../practice/practice.service';
import { StatsService } from '../practice/stats.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeContent } from '../questions/normalize';
import { validateOptions } from '../questions/question-rules';
import {
  AI_CLIENT,
  CHAT_AI_CLIENT,
  type AiClient,
  AiInvalidOutputError,
  AiUnavailableError,
  type AiUsageInfo,
} from './ai-client';
import * as tasks from './ai-tasks';
import { AiUsageService } from './ai-usage.service';
import {
  DraftLessonDto,
  FillGapDto,
  GenerateQuestionsDto,
  ReviewQuestionsDto,
  SuggestBlueprintDto,
} from './dto/ai.dto';
import { fallbackAdvice, pickWeaknessQuestions } from './weakness';

const MAX_SOURCE_CHARS = 60_000;
const RECOMMEND_COUNT = 10;
const REVIEW_BATCH = 20;
const FILL_BATCH = 10;

export interface ExplainResult {
  source: 'AI' | 'FALLBACK';
  content: string;
  /** Lý do dùng dự phòng, để hiện cho học viên */
  note?: string;
}

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: StatsService,
    private readonly practice: PracticeService,
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    // Ollama khi CHAT_PROVIDER=ollama, còn lại trùng `ai`
    @Inject(CHAT_AI_CLIENT) private readonly localAi: AiClient,
    private readonly usage: AiUsageService,
  ) {}

  // ---------- 1. Sinh câu hỏi từ tài liệu ----------

  /**
   * AI đề xuất câu hỏi từ tài liệu (PDF/txt/md tải lên, hoặc nội dung một bài
   * học). Câu hợp lệ được lưu ở trạng thái DRAFT để giảng viên duyệt; câu sai
   * định dạng bị bỏ. AI không phản hồi thì báo lỗi rõ ràng (giảng viên soạn tay).
   */
  async generateQuestions(
    actor: JwtPayload,
    courseId: string,
    dto: GenerateQuestionsDto,
    file?: Express.Multer.File,
    stream?: tasks.QuestionStream,
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course) throw new NotFoundException('Không tìm thấy khóa học');
    if (!canManageCourse(course, actor)) {
      throw new ForbiddenException(
        'Bạn không phải giảng viên của khóa học này',
      );
    }
    const topic = await this.prisma.topic.findFirst({
      where: { id: dto.topicId, courseId },
    });
    if (!topic)
      throw new BadRequestException('Chủ đề không thuộc khóa học này');

    // Kiểm tra cả khi tải file: lessonId vẫn được gắn vào câu hỏi sinh ra
    const lesson = dto.lessonId
      ? await this.prisma.lesson.findFirst({
          where: { id: dto.lessonId, chapter: { courseId } },
        })
      : null;
    if (dto.lessonId && !lesson) {
      throw new BadRequestException('Bài học không thuộc khóa học này');
    }

    // Ưu tiên file tải lên, rồi đến nội dung bài học, cuối cùng là văn bản dán vào
    const { pdfBase64, text: fileText } = readSource(file);
    const text = file
      ? fileText
      : lesson
        ? `${lesson.title}\n\n${tasks.relevantLessonContext(lesson.content, topic.name)}`
        : dto.text;
    if (!pdfBase64 && !text?.trim()) {
      throw new BadRequestException(
        'Cần tài liệu: tải file, chọn bài học hoặc dán nội dung',
      );
    }
    assertSourceSize(text);

    await this.usage.assertQuota(actor.sub, AiFeature.GENERATE_QUESTIONS);
    // Few-shot: vài câu đã duyệt cùng chủ đề làm mẫu (ngân hàng chung, không lấy câu cá nhân)
    const examples = await this.prisma.question.findMany({
      where: {
        topicId: topic.id,
        status: QuestionStatus.ACTIVE,
        ownerId: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: {
        type: true,
        content: true,
        options: {
          orderBy: { position: 'asc' },
          select: { content: true, isCorrect: true },
        },
      },
    });
    let created = 0;
    let rejected = 0;
    let duplicates = 0;
    const seen = new Set(
      (
        await this.prisma.question.findMany({
          where: { courseId, ownerId: null },
          select: { content: true },
        })
      ).map((q) => normalizeContent(q.content)),
    );
    try {
      const result = await tasks.streamGeneratedQuestions(
        this.ai,
        {
          topicName: topic.name,
          difficulty: dto.difficulty,
          count: dto.count,
          text,
          pdfBase64,
          types: dto.types,
          examples,
          signal: stream?.signal,
        },
        async (q) => {
          if (
            !q.content.trim() ||
            !(dto.types ?? Object.values(QuestionType)).includes(q.type) ||
            validateOptions(q.type, q.options) !== null
          ) {
            rejected++;
            return;
          }
          const key = normalizeContent(q.content);
          if (!key || seen.has(key)) {
            duplicates++;
            return;
          }
          seen.add(key);
          const saved = await this.prisma.question.create({
            data: {
              courseId,
              topicId: topic.id,
              lessonId: dto.lessonId ?? null,
              createdById: actor.sub,
              type: q.type,
              difficulty: dto.difficulty,
              content: q.content.trim(),
              explanation: q.explanation.trim(),
              sourceExcerpt: q.sourceExcerpt.trim().slice(0, 2000) || null,
              source: QuestionSource.AI,
              status: QuestionStatus.DRAFT,
              options: {
                create: q.options.map((o, position) => ({
                  content: o.content.trim(),
                  isCorrect: o.isCorrect,
                  position,
                })),
              },
            },
            select: { id: true, content: true },
          });
          created++;
          stream?.onQuestion({ ...saved, options: q.options });
        },
      );
      rejected += result.rejected;
      await this.usage.log(
        actor.sub,
        AiFeature.GENERATE_QUESTIONS,
        AiCallStatus.SUCCESS,
        result.usage,
      );
      return { created, skipped: rejected, duplicates };
    } catch (e) {
      await this.usage.log(
        actor.sub,
        AiFeature.GENERATE_QUESTIONS,
        AiCallStatus.FAILED,
        undefined,
        e,
      );
      if (e instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(
          `${e.message}. Bạn vẫn có thể soạn câu hỏi thủ công hoặc thử lại sau.`,
        );
      }
      throw e;
    }
  }

  // ---------- 1a. Soạn nháp nội dung bài học ----------

  /**
   * AI viết nháp nội dung bài đọc (Markdown) theo tiêu đề bài, dàn bài khóa và
   * tài liệu tải lên nếu có. Không lưu gì: giảng viên xem, sửa rồi tự lưu bài.
   */
  async draftLesson(
    actor: JwtPayload,
    courseId: string,
    dto: DraftLessonDto,
    file?: Express.Multer.File,
  ) {
    const course = await this.assertManage(actor, courseId);
    const { text, pdfBase64 } = readSource(file);
    assertSourceSize(text);
    const chapters = await this.prisma.chapter.findMany({
      where: { courseId },
      orderBy: { position: 'asc' },
      select: {
        title: true,
        lessons: { orderBy: { position: 'asc' }, select: { title: true } },
      },
    });

    await this.usage.assertQuota(actor.sub, AiFeature.DRAFT_LESSON);
    let result;
    try {
      // Chưa có key Gemini thì soạn bằng AI chạy trên máy (nếu đã cấu hình)
      const ai = this.ai.available ? this.ai : this.localAi;
      result = await tasks.draftLesson(ai, {
        courseTitle: course.title,
        level: course.level ? LEVEL_TEXT[course.level] : '',
        outline: chapters.map((c) => ({
          chapter: c.title,
          lessons: c.lessons.map((l) => l.title),
        })),
        title: dto.title,
        notes: dto.notes,
        text,
        pdfBase64,
      });
    } catch (e) {
      await this.usage.log(
        actor.sub,
        AiFeature.DRAFT_LESSON,
        AiCallStatus.FAILED,
        undefined,
        e,
      );
      if (e instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(
          `${e.message}. Bạn vẫn có thể tự soạn nội dung bài hoặc thử lại sau.`,
        );
      }
      throw e;
    }
    await this.usage.log(
      actor.sub,
      AiFeature.DRAFT_LESSON,
      AiCallStatus.SUCCESS,
      result.usage,
    );
    // Mô hình hay bọc cả bài trong ```markdown ... ```: bỏ khung đó để xem trước hiển thị đúng.
    let content = result.text.trim();
    const fence = /^```(?:markdown|md)?[ \t]*\n/i;
    if (fence.test(content)) {
      content = content.replace(fence, '').replace(/(\n```\s*)+$/, '');
      // Lỡ xóa dấu đóng của khối code cuối bài thì trả lại
      if ((content.match(/^```/gm) ?? []).length % 2) content += '\n```';
    }
    return { content: content.trim() };
  }

  // ---------- 1b. AI rà soát câu hỏi (FR-23) ----------

  /**
   * Gắn cờ cảnh báo cho câu chờ duyệt / câu nhập từ Excel. Chỉ là cảnh báo:
   * giảng viên vẫn duyệt được mọi câu, kể cả khi AI lỗi.
   */
  async reviewQuestions(
    actor: JwtPayload,
    courseId: string,
    dto: ReviewQuestionsDto,
  ) {
    await this.assertManage(actor, courseId);
    const bankWhere = { courseId, ownerId: null } as const;
    const questions = await this.prisma.question.findMany({
      where: dto.questionIds?.length
        ? { ...bankWhere, id: { in: dto.questionIds } }
        : {
            ...bankWhere,
            OR: [
              { status: QuestionStatus.DRAFT },
              { source: QuestionSource.IMPORT, status: QuestionStatus.ACTIVE },
            ],
            // Chưa rà, hoặc rà bằng model khác
            NOT: { aiReview: { model: this.ai.model } },
          },
      orderBy: { createdAt: 'desc' },
      take: REVIEW_BATCH,
      include: { options: { orderBy: { position: 'asc' } } },
    });
    if (
      dto.questionIds?.length &&
      questions.length !== dto.questionIds.length
    ) {
      throw new NotFoundException('Có câu hỏi không thuộc khóa học này');
    }
    if (questions.length === 0) return { reviewed: 0, flagged: 0, rejected: 0 };

    // Câu đang dùng cùng chủ đề, để AI phát hiện trùng ý (giới hạn cho vừa prompt)
    const bank = await this.prisma.question.findMany({
      where: {
        ...bankWhere,
        status: QuestionStatus.ACTIVE,
        topicId: { in: [...new Set(questions.map((q) => q.topicId))] },
        id: { notIn: questions.map((q) => q.id) },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: { content: true },
    });

    await this.usage.assertQuota(actor.sub, AiFeature.REVIEW_QUESTIONS);
    let result;
    try {
      result = await tasks.reviewQuestions(this.ai, {
        questions: questions.map((q) => ({
          type: q.type,
          content: q.content,
          options: q.options,
        })),
        bank: bank.map((b) => b.content),
      });
    } catch (e) {
      await this.usage.log(
        actor.sub,
        AiFeature.REVIEW_QUESTIONS,
        AiCallStatus.FAILED,
        undefined,
        e,
      );
      if (e instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(
          `${e.message}. Bạn vẫn duyệt câu hỏi bình thường được.`,
        );
      }
      throw e;
    }

    // Mỗi câu lấy kết quả đầu tiên có index hợp lệ; index lạ hoặc lặp thì bỏ
    const byIndex = new Map<number, tasks.ReviewItem>();
    let rejected = result.rejected;
    for (const item of result.items) {
      const ok = item.index >= 1 && item.index <= questions.length;
      if (!ok || byIndex.has(item.index)) rejected++;
      else byIndex.set(item.index, item);
    }
    await this.prisma.$transaction(
      [...byIndex].map(([index, item]) => {
        const data = {
          flags: [...new Set(item.flags)],
          note: item.note.trim().slice(0, 1000),
          model: result.usage.model,
        };
        const questionId = questions[index - 1].id;
        return this.prisma.aiQuestionReview.upsert({
          where: { questionId },
          create: { questionId, ...data },
          update: data,
        });
      }),
    );
    await this.usage.log(
      actor.sub,
      AiFeature.REVIEW_QUESTIONS,
      AiCallStatus.SUCCESS,
      result.usage,
    );
    return {
      reviewed: byIndex.size,
      flagged: [...byIndex.values()].filter((i) => i.flags.length > 0).length,
      rejected,
    };
  }

  // ---------- 1c. AI bổ sung giải thích còn thiếu (FR-25) ----------

  /**
   * Viết giải thích cho tối đa 10 câu ngân hàng chưa có giải thích. Kết quả
   * chỉ là đề xuất (suggested_explanation), giảng viên bấm dùng mới thay vào.
   */
  async fillExplanations(
    actor: JwtPayload,
    courseId: string,
    dto: ReviewQuestionsDto,
  ) {
    await this.assertManage(actor, courseId);
    const questions = await this.prisma.question.findMany({
      where: {
        courseId,
        ownerId: null,
        status: { in: [QuestionStatus.DRAFT, QuestionStatus.ACTIVE] },
        explanation: '',
        suggestedExplanation: null,
        ...(dto.questionIds?.length ? { id: { in: dto.questionIds } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: FILL_BATCH,
      include: {
        options: { orderBy: { position: 'asc' } },
        lesson: { select: { title: true, content: true } },
      },
    });
    if (questions.length === 0) return { suggested: 0, rejected: 0 };

    await this.usage.assertQuota(actor.sub, AiFeature.FILL_EXPLANATIONS);
    let result;
    try {
      result = await tasks.fillExplanations(this.ai, {
        questions: questions.map((q) => ({
          content: q.content,
          options: q.options,
          lesson: q.lesson ?? undefined,
        })),
      });
    } catch (e) {
      await this.usage.log(
        actor.sub,
        AiFeature.FILL_EXPLANATIONS,
        AiCallStatus.FAILED,
        undefined,
        e,
      );
      if (e instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(
          `${e.message}. Bạn vẫn có thể tự viết giải thích hoặc thử lại sau.`,
        );
      }
      throw e;
    }

    const byIndex = new Map<number, string>();
    let rejected = result.rejected;
    for (const item of result.items) {
      const text = item.explanation.trim();
      const ok = item.index >= 1 && item.index <= questions.length && text;
      if (!ok || byIndex.has(item.index)) rejected++;
      else byIndex.set(item.index, text.slice(0, 2000));
    }
    await this.prisma.$transaction(
      [...byIndex].map(([index, text]) =>
        this.prisma.question.updateMany({
          // Giảng viên vừa tự viết giải thích trong lúc chờ AI thì không đè
          where: { id: questions[index - 1].id, explanation: '' },
          data: { suggestedExplanation: text },
        }),
      ),
    );
    await this.usage.log(
      actor.sub,
      AiFeature.FILL_EXPLANATIONS,
      AiCallStatus.SUCCESS,
      result.usage,
    );
    return { suggested: byIndex.size, rejected };
  }

  // ---------- 1d. AI đề xuất ma trận đề (FR-26) ----------

  /**
   * AI đề xuất ma trận; server kiểm tra (chủ đề có thật, số câu dương, không
   * trùng cặp, không vượt giới hạn) rồi đếm câu ACTIVE để báo chỗ thiếu.
   * Không lưu gì: giảng viên xem, sửa rồi tự lưu thành đề thi thử.
   */
  async suggestBlueprint(
    actor: JwtPayload,
    courseId: string,
    dto: SuggestBlueprintDto,
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        topics: { orderBy: { name: 'asc' } },
        chapters: {
          orderBy: { position: 'asc' },
          include: {
            lessons: { orderBy: { position: 'asc' }, select: { title: true } },
          },
        },
      },
    });
    if (!course) throw new NotFoundException('Không tìm thấy khóa học');
    if (!canManageCourse(course, actor)) {
      throw new ForbiddenException(
        'Bạn không phải giảng viên của khóa học này',
      );
    }
    if (course.topics.length === 0) {
      throw new BadRequestException('Khóa học chưa có chủ đề nào');
    }
    const pools = await loadPools(this.prisma, courseId);
    const available = (topicId: string, d: string) =>
      pools.get(poolKey(topicId, d))?.length ?? 0;
    const totalQuestions = dto.totalQuestions ?? 30;
    const durationMin = dto.durationMin ?? 45;

    await this.usage.assertQuota(actor.sub, AiFeature.SUGGEST_BLUEPRINT);
    let suggestion: tasks.BlueprintSuggestion;
    let usage: AiUsageInfo | undefined;
    try {
      ({ data: suggestion, usage } = await tasks.suggestBlueprint(this.ai, {
        courseTitle: course.title,
        outline: course.chapters.map((c) => ({
          chapter: c.title,
          lessons: c.lessons.map((l) => l.title),
        })),
        topics: course.topics.map((t) => ({
          name: t.name,
          EASY: available(t.id, 'EASY'),
          MEDIUM: available(t.id, 'MEDIUM'),
          HARD: available(t.id, 'HARD'),
        })),
        goal: dto.goal?.trim() ?? '',
        totalQuestions,
        durationMin,
      }));
      checkSuggestion(suggestion);
    } catch (e) {
      await this.usage.log(
        actor.sub,
        AiFeature.SUGGEST_BLUEPRINT,
        AiCallStatus.FAILED,
        usage,
        e,
      );
      if (e instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(
          `${e.message}. Bạn vẫn có thể tự lập ma trận đề.`,
        );
      }
      throw e;
    }

    const byName = new Map(
      course.topics.map((t) => [normalizeContent(t.name), t]),
    );
    const rules = suggestion.rules.map((r) => {
      const topic = byName.get(normalizeContent(r.topic))!;
      return {
        topicId: topic.id,
        topicName: topic.name,
        difficulty: r.difficulty,
        count: r.count,
        available: available(topic.id, r.difficulty),
      };
    });
    await this.usage.log(
      actor.sub,
      AiFeature.SUGGEST_BLUEPRINT,
      AiCallStatus.SUCCESS,
      usage,
    );
    return {
      title: suggestion.title.trim().slice(0, 200) || 'Đề thi thử',
      durationSec: suggestion.durationMin * 60,
      rationale: suggestion.rationale.trim(),
      rules,
      shortage: rules
        .filter((r) => r.available < r.count)
        .map((r) => ({ ...r, missing: r.count - r.available })),
    };

    /** Đề xuất phải dùng đúng chủ đề của khóa và đủ điều kiện lưu thành đề */
    function checkSuggestion(s: tasks.BlueprintSuggestion) {
      const bad = (why: string) => {
        throw new AiInvalidOutputError(
          `AI đề xuất ma trận không hợp lệ (${why})`,
        );
      };
      const names = new Set(
        course!.topics.map((t) => normalizeContent(t.name)),
      );
      if (s.rules.length === 0) bad('không có dòng nào');
      const keys = new Set<string>();
      for (const r of s.rules) {
        if (!names.has(normalizeContent(r.topic)))
          bad(`chủ đề lạ "${r.topic}"`);
        if (r.count < 1 || r.count > 100) bad(`số câu ${r.count}`);
        const key = `${normalizeContent(r.topic)}|${r.difficulty}`;
        if (keys.has(key)) bad('trùng chủ đề và độ khó');
        keys.add(key);
      }
      const total = s.rules.reduce((n, r) => n + r.count, 0);
      if (total > MAX_PAPER_QUESTIONS) bad(`tổng ${total} câu`);
      if (s.durationMin < 1 || s.durationMin > 180)
        bad(`${s.durationMin} phút`);
    }
  }

  /**
   * Sinh bù câu cho ô thiếu của ma trận: dùng nội dung các bài học của khóa
   * làm tài liệu, đi qua đúng luồng sinh câu hỏi (vào DRAFT, loại trùng).
   */
  async fillGap(actor: JwtPayload, courseId: string, dto: FillGapDto) {
    await this.assertManage(actor, courseId);
    const topic = await this.prisma.topic.findFirst({
      where: { id: dto.topicId, courseId },
    });
    if (!topic)
      throw new BadRequestException('Chủ đề không thuộc khóa học này');
    const lessons = await this.prisma.lesson.findMany({
      where: { chapter: { courseId }, content: { not: '' } },
      orderBy: [{ chapter: { position: 'asc' } }, { position: 'asc' }],
      select: {
        title: true,
        content: true,
        chapter: { select: { title: true } },
      },
    });
    // Chương cùng tên chủ đề thì chỉ lấy chương đó, không có mới tìm trong cả khóa
    const own = lessons.filter((l) => l.chapter.title === topic.name);
    const text = tasks.relevantLessonContext(
      (own.length ? own : lessons)
        .map((l) => `## ${l.title}\n${l.content}`)
        .join('\n\n'),
      topic.name,
    );
    if (!text.trim()) {
      throw new BadRequestException(
        'Khóa học chưa có nội dung bài học để AI dựa vào; hãy dùng "Tạo bằng AI" với tài liệu',
      );
    }
    return this.generateQuestions(actor, courseId, {
      topicId: dto.topicId,
      difficulty: dto.difficulty,
      count: dto.count,
      text,
    });
  }

  private async assertManage(actor: JwtPayload, courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course) throw new NotFoundException('Không tìm thấy khóa học');
    if (!canManageCourse(course, actor)) {
      throw new ForbiddenException(
        'Bạn không phải giảng viên của khóa học này',
      );
    }
    return course;
  }

  // ---------- 2. Giải thích đáp án ----------

  /**
   * Sinh sẵn giải thích cho câu sai (chạy trong hàng đợi), tính vào lượt giải thích
   * của học viên. Câu đã có cache thì không gọi AI; câu AI không trả lời thì bỏ qua,
   * học viên bấm "Giải thích" sẽ hỏi lại.
   */
  async prewarmExplanations(userId: string, questionIds: string[]) {
    if (!this.ai.available) return;
    const user = { sub: userId, email: '', role: Role.STUDENT };
    for (const id of questionIds) await this.explain(user, id);
  }

  /**
   * Giải thích một câu học viên đã làm (ôn tập/thi thử, không áp dụng thi
   * chính thức). Dựa trên bài học gắn với câu hỏi; dùng chung cache cho mọi
   * học viên. AI không phản hồi hoặc hết lượt thì trả giải thích của giảng
   * viên kèm trích đoạn bài học.
   */
  async explain(user: JwtPayload, questionId: string): Promise<ExplainResult> {
    const question = await this.prisma.question.findUnique({
      where: { id: questionId },
      include: {
        options: { orderBy: { position: 'asc' } },
        lesson: { select: { title: true, content: true } },
        course: { select: { instructorId: true, deletedAt: true } },
        aiExplanation: true,
      },
    });
    if (!question) throw new NotFoundException('Không tìm thấy câu hỏi');
    const answered = await this.prisma.practiceAnswer.findFirst({
      where: {
        questionId,
        isCorrect: { not: null },
        attempt: { userId: user.sub, ...ANSWERS_SHOWN },
      },
      select: { questionId: true },
    });
    if ((await openTestQuestionIds(this.prisma, user.sub)).has(questionId)) {
      throw new ForbiddenException(
        'Câu này đang nằm trong bài kiểm tra bạn chưa nộp',
      );
    }
    // Chỉ giải thích câu đã được chấm, để không lộ đáp án câu chưa làm
    if (
      !answered &&
      question.ownerId !== user.sub &&
      !canManageCourse(question.course, user)
    ) {
      throw new ForbiddenException(
        'Bạn cần làm câu này trước khi xem giải thích',
      );
    }

    // Chỉ dùng lại giải thích của đúng model đang chạy: đổi model thì giải thích lại
    if (question.aiExplanation?.model === this.ai.fastModel) {
      return { source: 'AI', content: question.aiExplanation.content };
    }
    const fallback = (note: string): ExplainResult => ({
      source: 'FALLBACK',
      note,
      content: [
        question.explanation || 'Câu hỏi chưa có giải thích của giảng viên.',
        question.lesson
          ? `Xem lại bài "${question.lesson.title}": ${excerpt(question.lesson.content)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    });

    if (!(await this.usage.withinQuota(user.sub, AiFeature.EXPLAIN))) {
      return fallback('Đã hết lượt giải thích AI hôm nay');
    }
    try {
      const result = await tasks.explain(this.ai, {
        question: question.content,
        options: question.options.map((o) => ({
          content: o.content,
          isCorrect: o.isCorrect,
        })),
        teacherExplanation: question.explanation,
        lesson: question.lesson ?? undefined,
      });
      const cached = { content: result.text, model: result.usage.model };
      await this.prisma.aiExplanation.upsert({
        where: { questionId },
        create: { questionId, ...cached },
        update: cached,
      });
      await this.usage.log(
        user.sub,
        AiFeature.EXPLAIN,
        AiCallStatus.SUCCESS,
        result.usage,
      );
      return { source: 'AI', content: result.text };
    } catch (e) {
      if (!(e instanceof AiUnavailableError)) throw e;
      await this.usage.log(
        user.sub,
        AiFeature.EXPLAIN,
        AiCallStatus.FALLBACK,
        undefined,
        e,
      );
      return fallback(e.message);
    }
  }

  // ---------- 3. Gợi ý ôn theo điểm yếu ----------

  /** Chủ đề yếu, số câu sẽ ôn và lời khuyên (AI, hoặc soạn sẵn khi AI không phản hồi). */
  async recommendation(user: JwtPayload, courseId: string) {
    await assertLearner(this.prisma, user, courseId);
    const [course, weakness] = await Promise.all([
      this.prisma.course.findUniqueOrThrow({
        where: { id: courseId },
        select: { title: true },
      }),
      this.weakness(user, courseId),
    ]);
    const { overview, questionIds } = weakness;
    const weakTopics = overview.byTopic
      .filter((t) => t.level === 'WEAK' || t.level === 'FAIR')
      .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0));
    const unresolvedWrong = weakness.unresolvedWrong.length;

    let advice: { source: 'AI' | 'FALLBACK'; text: string };
    const noData = overview.total.answered === 0;
    if (noData || !(await this.usage.withinQuota(user.sub, AiFeature.ADVICE))) {
      advice = {
        source: 'FALLBACK',
        text: fallbackAdvice(weakTopics, unresolvedWrong),
      };
    } else {
      try {
        const r = await tasks.advise(this.ai, {
          courseTitle: course.title,
          weakTopics: weakTopics.map((t) => ({
            name: t.name,
            accuracy: t.accuracy,
            answered: t.answered,
          })),
          unresolvedWrong,
        });
        await this.usage.log(
          user.sub,
          AiFeature.ADVICE,
          AiCallStatus.SUCCESS,
          r.usage,
        );
        advice = { source: 'AI', text: r.text };
      } catch (e) {
        if (!(e instanceof AiUnavailableError)) throw e;
        await this.usage.log(
          user.sub,
          AiFeature.ADVICE,
          AiCallStatus.FALLBACK,
          undefined,
          e,
        );
        advice = {
          source: 'FALLBACK',
          text: fallbackAdvice(weakTopics, unresolvedWrong),
        };
      }
    }
    return {
      weakTopics: weakTopics.map(({ id, name, accuracy, level, answered }) => ({
        id,
        name,
        accuracy,
        level,
        answered,
      })),
      unresolvedWrong,
      questionCount: questionIds.length,
      advice,
    };
  }

  async startRecommended(user: JwtPayload, courseId: string) {
    await assertLearner(this.prisma, user, courseId);
    return this.practice.startWeakness(
      user,
      courseId,
      (await this.weakness(user, courseId)).questionIds,
    );
  }

  // ---------- Hỗ trợ ----------

  /** Thống kê theo chủ đề, câu sai chưa sửa và bộ câu ôn chọn từ đó (mỗi truy vấn chạy một lần). */
  private async weakness(user: JwtPayload, courseId: string) {
    const [overview, unresolvedWrong, questions, correct] = await Promise.all([
      this.stats.overview(user, courseId),
      this.stats.unresolvedWrongIds(user.sub, courseId),
      this.prisma.question.findMany({
        where: { courseId, status: QuestionStatus.ACTIVE },
        select: { id: true, topicId: true },
      }),
      this.prisma.practiceAnswer.findMany({
        where: {
          isCorrect: true,
          attempt: { userId: user.sub, courseId, ...REVEALED_ATTEMPT },
        },
        select: { questionId: true },
      }),
    ]);
    const byTopic = new Map<string, string[]>();
    for (const q of questions)
      byTopic.set(q.topicId, [...(byTopic.get(q.topicId) ?? []), q.id]);
    const questionIds = pickWeaknessQuestions({
      unresolvedWrong,
      topics: overview.byTopic.map((t) => ({
        topicId: t.id,
        name: t.name,
        level: t.level,
        accuracy: t.accuracy,
        questionIds: byTopic.get(t.id) ?? [],
      })),
      answeredCorrect: new Set(correct.map((c) => c.questionId)),
      count: RECOMMEND_COUNT,
    });
    return { overview, unresolvedWrong, questionIds };
  }

  /** Trạng thái AI cho giao diện (có cấu hình không, model nào) */
  status() {
    return {
      available: this.ai.available,
      model: this.ai.model,
      fastModel: this.ai.fastModel,
      webSearch: this.ai.webSearch,
    };
  }
}

const LEVEL_TEXT: Record<CourseLevel, string> = {
  THCS: 'Trung học cơ sở (lớp 6–9)',
  THPT: 'Trung học phổ thông (lớp 10–12)',
};

/** Tài liệu tải lên: PDF gửi thẳng cho AI, file chữ (.txt/.md) đọc thành văn bản */
function readSource(file?: Express.Multer.File): {
  text?: string;
  pdfBase64?: string;
} {
  if (!file) return {};
  return file.originalname.toLowerCase().endsWith('.pdf')
    ? { pdfBase64: file.buffer.toString('base64') }
    : { text: file.buffer.toString('utf8') };
}

function assertSourceSize(text?: string) {
  if (text && text.length > MAX_SOURCE_CHARS) {
    throw new BadRequestException(
      `Tài liệu dài quá ${MAX_SOURCE_CHARS.toLocaleString('vi-VN')} ký tự, hãy chia nhỏ`,
    );
  }
}

/** Trích đoạn đầu bài học (bỏ ký hiệu markdown) làm gợi ý khi không có AI */
function excerpt(markdown: string, max = 400): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#*_`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max)}…` : plain;
}
