import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import {
  AiCallStatus,
  AiFeature,
  QuestionSource,
  QuestionStatus,
} from '../generated/prisma/client';
import { assertLearner } from '../practice/learner-access';
import { PracticeService } from '../practice/practice.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeContent } from '../questions/normalize';
import { validateOptions } from '../questions/question-rules';
import { AI_CLIENT, type AiClient, AiUnavailableError } from './ai-client';
import * as tasks from './ai-tasks';
import { AiUsageService } from './ai-usage.service';
import { CreatePersonalSetDto, ReportQuestionDto } from './dto/ai.dto';

// Tài liệu học viên tự dán ngắn hơn của giảng viên để giới hạn chi phí
const MAX_LEARNER_SOURCE_CHARS = 20_000;

const SET_QUESTIONS = {
  where: { status: QuestionStatus.PERSONAL },
  orderBy: { createdAt: 'asc' },
  select: {
    id: true,
    type: true,
    difficulty: true,
    content: true,
    explanation: true,
    sourceExcerpt: true,
    reportedAt: true,
    reportNote: true,
    topic: { select: { id: true, name: true } },
    options: {
      orderBy: { position: 'asc' },
      select: { id: true, content: true, isCorrect: true },
    },
  },
} as const;

/**
 * Bộ câu cá nhân (FR-28, ADR-006): học viên tự soạn câu bằng AI. Câu chỉ chủ
 * sở hữu thấy (404 với người khác), không vào ngân hàng chung, kỳ thi hay
 * thống kê năng lực; có thể đề xuất một bản chép cho giảng viên duyệt.
 */
@Injectable()
export class PersonalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly practices: PracticeService,
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    private readonly usage: AiUsageService,
  ) {}

  async create(
    user: JwtPayload,
    dto: CreatePersonalSetDto,
    stream?: tasks.QuestionStream,
  ) {
    await assertLearner(this.prisma, user, dto.courseId);
    const topic = await this.prisma.topic.findFirst({
      where: { id: dto.topicId, courseId: dto.courseId },
    });
    if (!topic)
      throw new BadRequestException('Chủ đề không thuộc khóa học này');
    const lesson = dto.lessonId
      ? await this.prisma.lesson.findFirst({
          where: { id: dto.lessonId, chapter: { courseId: dto.courseId } },
        })
      : null;
    if (dto.lessonId && !lesson) {
      throw new BadRequestException('Bài học không thuộc khóa học này');
    }
    const text = lesson
      ? `${lesson.title}\n\n${tasks.relevantLessonContext(lesson.content, topic.name)}`
      : (dto.text ?? '').trim();
    if (!text) {
      throw new BadRequestException(
        'Cần tài liệu: chọn bài học hoặc dán nội dung',
      );
    }
    if (text.length > MAX_LEARNER_SOURCE_CHARS) {
      throw new BadRequestException(
        `Tài liệu dài quá ${MAX_LEARNER_SOURCE_CHARS.toLocaleString('vi-VN')} ký tự, hãy chia nhỏ`,
      );
    }

    await this.usage.assertQuota(user.sub, AiFeature.PERSONAL_QUESTIONS);
    // Chỉ tạo bộ khi có câu để lưu: AI lỗi hay bị hủy sớm không để lại bộ rỗng
    let setId: string | undefined;
    const ensureSet = async () =>
      (setId ??= (
        await this.prisma.questionSet.create({
          data: {
            ownerId: user.sub,
            courseId: dto.courseId,
            lessonId: lesson?.id ?? null,
            title:
              dto.title?.trim() ||
              `${lesson?.title ?? topic.name} (${new Date().toLocaleDateString('vi-VN')})`,
          },
          select: { id: true },
        })
      ).id);
    let created = 0;
    let skipped = 0;
    let duplicates = 0;
    const seen = new Set<string>();
    try {
      const result = await tasks.streamGeneratedQuestions(
        this.ai,
        {
          topicName: topic.name,
          difficulty: dto.difficulty,
          count: dto.count,
          text,
          signal: stream?.signal,
        },
        async (q) => {
          const key = normalizeContent(q.content);
          if (!key || validateOptions(q.type, q.options) !== null) {
            skipped++;
            return;
          }
          if (seen.has(key)) {
            duplicates++;
            return;
          }
          seen.add(key);
          const saved = await this.prisma.question.create({
            data: {
              courseId: dto.courseId,
              topicId: topic.id,
              lessonId: lesson?.id ?? null,
              createdById: user.sub,
              ownerId: user.sub,
              setId: await ensureSet(),
              status: QuestionStatus.PERSONAL,
              source: QuestionSource.AI,
              type: q.type,
              difficulty: dto.difficulty,
              content: q.content.trim(),
              explanation: q.explanation.trim(),
              sourceExcerpt: q.sourceExcerpt.trim().slice(0, 2000) || null,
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
      skipped += result.rejected;
      await this.usage.log(
        user.sub,
        AiFeature.PERSONAL_QUESTIONS,
        AiCallStatus.SUCCESS,
        result.usage,
      );
      return { id: await ensureSet(), created, skipped, duplicates };
    } catch (e) {
      await this.usage.log(
        user.sub,
        AiFeature.PERSONAL_QUESTIONS,
        AiCallStatus.FAILED,
        undefined,
        e,
      );
      if (e instanceof AiUnavailableError) {
        throw new ServiceUnavailableException(`${e.message}. Hãy thử lại sau.`);
      }
      throw e;
    }
  }

  async list(user: JwtPayload, courseId: string) {
    const sets = await this.prisma.questionSet.findMany({
      where: { ownerId: user.sub, courseId },
      orderBy: { createdAt: 'desc' },
      include: {
        lesson: { select: { id: true, title: true } },
        _count: { select: { questions: true } },
      },
    });
    return sets.map(({ _count, ...s }) => ({
      ...s,
      questionCount: _count.questions,
    }));
  }

  async get(user: JwtPayload, setId: string) {
    const set = await this.prisma.questionSet.findFirst({
      where: { id: setId, ownerId: user.sub },
      include: {
        lesson: { select: { id: true, title: true } },
        questions: SET_QUESTIONS,
      },
    });
    if (!set) throw new NotFoundException('Không tìm thấy bộ câu');
    return set;
  }

  async remove(user: JwtPayload, setId: string) {
    const own = { id: setId, ownerId: user.sub };
    // Câu cá nhân xóa kèm lượt làm của chính học viên đó
    const [, { count }] = await this.prisma.$transaction([
      this.prisma.practiceAnswer.deleteMany({
        where: { question: { set: own } },
      }),
      this.prisma.questionSet.deleteMany({ where: own }),
    ]);
    if (count === 0) throw new NotFoundException('Không tìm thấy bộ câu');
  }

  practice(user: JwtPayload, setId: string) {
    return this.practices.startPersonal(user, setId);
  }

  /** Báo câu cá nhân sai: đánh dấu để học viên biết và để theo dõi chất lượng AI */
  async report(user: JwtPayload, questionId: string, dto: ReportQuestionDto) {
    await this.ownQuestion(user, questionId);
    await this.prisma.question.update({
      where: { id: questionId },
      data: {
        reportedAt: new Date(),
        reportNote: dto.note?.trim().slice(0, 500) || null,
      },
    });
  }

  /**
   * Đề xuất câu cho giảng viên: chép thành câu mới DRAFT trong ngân hàng
   * khóa; câu gốc vẫn của học viên. Trùng ngân hàng hoặc đã đề xuất thì 409.
   */
  async propose(user: JwtPayload, questionId: string) {
    const q = await this.ownQuestion(user, questionId);
    const key = normalizeContent(q.content);
    const bank = await this.prisma.question.findMany({
      where: { courseId: q.courseId, ownerId: null },
      select: { content: true },
    });
    if (bank.some((b) => normalizeContent(b.content) === key)) {
      throw new ConflictException(
        'Câu này đã có trong ngân hàng (hoặc đã được đề xuất)',
      );
    }
    const copy = await this.prisma.question.create({
      data: {
        courseId: q.courseId,
        topicId: q.topicId,
        lessonId: q.lessonId,
        createdById: user.sub,
        proposedById: user.sub,
        status: QuestionStatus.DRAFT,
        source: QuestionSource.AI,
        type: q.type,
        difficulty: q.difficulty,
        content: q.content,
        explanation: q.explanation,
        sourceExcerpt: q.sourceExcerpt,
        options: {
          create: q.options.map((o) => ({
            content: o.content,
            isCorrect: o.isCorrect,
            position: o.position,
          })),
        },
      },
    });
    return { id: copy.id };
  }

  private async ownQuestion(user: JwtPayload, questionId: string) {
    const q = await this.prisma.question.findFirst({
      where: {
        id: questionId,
        ownerId: user.sub,
        status: QuestionStatus.PERSONAL,
      },
      include: { options: { orderBy: { position: 'asc' } } },
    });
    // Câu của người khác cũng trả 404 để không lộ là có
    if (!q) throw new NotFoundException('Không tìm thấy câu hỏi');
    return q;
  }
}
