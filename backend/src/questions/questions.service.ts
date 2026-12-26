import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { canManageCourse } from '../courses/course-access';
import {
  ExamStatus,
  Prisma,
  type Question,
  QuestionSource,
  QuestionStatus,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateQuestionDto,
  ListQuestionsQuery,
  OptionDto,
  TopicDto,
  UpdateQuestionDto,
  BulkQuestionsDto,
} from './dto/question.dto';
import { parseRow, ParsedQuestion } from './excel-import';
import { ImportFileError, readQuestionRows } from './excel-workbook';
import { validateOptions } from './question-rules';
import { foldVietnamese } from '../courses/slug';

const QUESTION_INCLUDE = {
  topic: { select: { id: true, name: true } },
  aiReview: { select: { flags: true, note: true, model: true } },
  proposedBy: { select: { fullName: true } },
  lesson: { select: { id: true, title: true } },
  options: {
    orderBy: { position: 'asc' },
    select: { id: true, content: true, isCorrect: true, position: true },
  },
} satisfies Prisma.QuestionInclude;

export interface ImportResult {
  created: number;
  createdTopics: string[];
  errors: { row: number; message: string }[];
}

@Injectable()
export class QuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Chủ đề ----------

  async listTopics(actor: JwtPayload, courseId: string) {
    await this.assertCourse(actor, courseId);
    const topics = await this.prisma.topic.findMany({
      where: { courseId },
      orderBy: { name: 'asc' },
      include: {
        _count: {
          select: { questions: { where: { status: QuestionStatus.ACTIVE } } },
        },
      },
    });
    return topics.map(({ _count, ...t }) => ({
      ...t,
      questionCount: _count.questions,
    }));
  }

  async createTopic(actor: JwtPayload, courseId: string, dto: TopicDto) {
    await this.assertCourse(actor, courseId);
    return this.saveTopic(() =>
      this.prisma.topic.create({ data: { courseId, name: dto.name.trim() } }),
    );
  }

  async renameTopic(actor: JwtPayload, topicId: string, dto: TopicDto) {
    await this.assertTopic(actor, topicId);
    return this.saveTopic(() =>
      this.prisma.topic.update({
        where: { id: topicId },
        data: { name: dto.name.trim() },
      }),
    );
  }

  async deleteTopic(actor: JwtPayload, topicId: string) {
    await this.assertTopic(actor, topicId);
    const count = await this.prisma.question.count({
      where: { topicId, ownerId: null },
    });
    if (count > 0) {
      throw new BadRequestException(
        `Chủ đề còn ${count} câu hỏi, hãy chuyển hoặc xóa câu hỏi trước`,
      );
    }
    // Câu cá nhân của học viên không thuộc ngân hàng: xóa theo chủ đề, kèm lượt làm
    const personal = { topicId, ownerId: { not: null } };
    await this.prisma.$transaction([
      this.prisma.practiceAnswer.deleteMany({ where: { question: personal } }),
      this.prisma.question.deleteMany({ where: personal }),
      this.prisma.topic.delete({ where: { id: topicId } }),
    ]);
  }

  private async saveTopic<T>(save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Khóa học đã có chủ đề cùng tên');
      }
      throw e;
    }
  }

  // ---------- Câu hỏi ----------

  async list(actor: JwtPayload, courseId: string, query: ListQuestionsQuery) {
    await this.assertCourse(actor, courseId);
    const where: Prisma.QuestionWhereInput = {
      courseId,
      // Câu cá nhân của học viên không thuộc ngân hàng (ADR-006)
      ownerId: null,
      topicId: query.topicId,
      type: query.type,
      difficulty: query.difficulty,
      // Mặc định ẩn câu đã lưu trữ
      status: query.status ?? { not: QuestionStatus.ARCHIVED },
      aiReview: !query.flag
        ? undefined
        : query.flag === 'ANY'
          ? { flags: { isEmpty: false } }
          : { flags: { has: query.flag } },
    };
    if (query.q) {
      // shortcut: lọc trong bộ nhớ, đủ cho vài nghìn dòng (khóa lớn nhất 2.438 câu); lớn hơn thì dùng extension unaccent.
      const needle = foldVietnamese(query.q);
      const rows = await this.prisma.question.findMany({
        where,
        select: { id: true, content: true },
      });
      where.id = {
        in: rows
          .filter((r) => foldVietnamese(r.content).includes(needle))
          .map((r) => r.id),
      };
    }
    const [total, items] = await Promise.all([
      this.prisma.question.count({ where }),
      this.prisma.question.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: QUESTION_INCLUDE,
      }),
    ]);
    return { total, page: query.page, pageSize: query.pageSize, items };
  }

  /**
   * Duyệt hoặc loại nhiều câu chờ duyệt. Chỉ tác động câu DRAFT của ngân hàng
   * khóa này; câu duyệt vẫn phải qua luật phương án như khi sửa từng câu.
   */
  async bulk(actor: JwtPayload, courseId: string, dto: BulkQuestionsDto) {
    await this.assertCourse(actor, courseId);
    const questions = await this.prisma.question.findMany({
      where: { id: { in: dto.ids }, courseId, ownerId: null },
      include: { options: true },
    });
    if (questions.length !== new Set(dto.ids).size) {
      throw new NotFoundException('Có câu hỏi không thuộc khóa học này');
    }
    const drafts = questions.filter((q) => q.status === QuestionStatus.DRAFT);
    const invalid =
      dto.action === 'APPROVE'
        ? drafts.filter((q) => validateOptions(q.type, q.options) !== null)
        : [];
    const target = drafts.filter((q) => !invalid.includes(q));
    const { count } = await this.prisma.question.updateMany({
      // Lọc lại theo trạng thái để hai thao tác đồng thời không duyệt chồng
      where: {
        id: { in: target.map((q) => q.id) },
        status: QuestionStatus.DRAFT,
      },
      data: {
        status:
          dto.action === 'APPROVE'
            ? QuestionStatus.ACTIVE
            : QuestionStatus.ARCHIVED,
      },
    });
    return {
      updated: count,
      // Câu không ở trạng thái chờ duyệt thì bỏ qua
      notDraft: questions.length - drafts.length,
      // Câu chưa hợp lệ (vd. một đáp án mà có 2 đáp án đúng) phải sửa trước khi duyệt
      invalid: invalid.map((q) => ({ id: q.id, content: q.content })),
    };
  }

  async get(actor: JwtPayload, questionId: string) {
    await this.assertQuestion(actor, questionId);
    return this.prisma.question.findUniqueOrThrow({
      where: { id: questionId },
      include: QUESTION_INCLUDE,
    });
  }

  async create(actor: JwtPayload, courseId: string, dto: CreateQuestionDto) {
    await this.assertCourse(actor, courseId);
    await this.assertRefs(courseId, dto.topicId, dto.lessonId);
    assertOptions(dto.type, dto.options);

    return this.prisma.question.create({
      data: {
        courseId,
        topicId: dto.topicId,
        lessonId: dto.lessonId ?? null,
        createdById: actor.sub,
        type: dto.type,
        difficulty: dto.difficulty,
        content: dto.content.trim(),
        explanation: dto.explanation?.trim() ?? '',
        options: {
          create: dto.options.map((o, position) => ({
            content: o.content.trim(),
            isCorrect: o.isCorrect,
            position,
          })),
        },
      },
      include: QUESTION_INCLUDE,
    });
  }

  async update(actor: JwtPayload, questionId: string, dto: UpdateQuestionDto) {
    const question = await this.assertQuestion(actor, questionId);
    await this.assertRefs(question.courseId, dto.topicId, dto.lessonId);
    if (
      (dto.topicId ?? question.topicId) !== question.topicId ||
      (dto.difficulty ?? question.difficulty) !== question.difficulty ||
      (dto.status ?? question.status) !== question.status
    ) {
      await this.assertExamsStillCovered(question);
    }

    const type = dto.type ?? question.type;
    const options =
      dto.options ??
      (await this.prisma.questionOption.findMany({
        where: { questionId },
        orderBy: { position: 'asc' },
      }));
    // Đổi loại câu hỏi mà không gửi phương án mới thì vẫn phải hợp lệ
    assertOptions(type, options);
    const archived = !!dto.status && dto.status !== QuestionStatus.ACTIVE;
    if (
      archived ||
      type !== question.type ||
      (dto.content ?? question.content).trim() !== question.content ||
      (dto.options && (await this.optionsChanged(questionId, dto.options)))
    ) {
      await this.assertNotReviewed(questionId);
    }

    const data: Prisma.QuestionUncheckedUpdateInput = {
      topicId: dto.topicId,
      lessonId: dto.lessonId,
      type,
      difficulty: dto.difficulty,
      content: dto.content?.trim(),
      explanation: dto.explanation?.trim(),
      status: dto.status,
      // Đã có giải thích mới (tự viết hoặc dùng bản AI) hoặc bấm bỏ: xóa đề xuất
      suggestedExplanation:
        dto.explanation !== undefined || dto.dismissSuggestion
          ? null
          : undefined,
    };

    if (archived) {
      // Khóa còn nháp: câu lưu trữ tự rời bài kiểm tra chương
      await this.prisma.chapterQuestion.deleteMany({ where: { questionId } });
    }
    if (!dto.options) {
      await this.prisma.question.update({ where: { id: questionId }, data });
    } else {
      const keep = dto.options.filter((o) => o.id).map((o) => o.id!);
      const existing = await this.prisma.questionOption.findMany({
        where: { questionId },
        select: { id: true },
      });
      const existingIds = new Set(existing.map((o) => o.id));
      if (keep.some((id) => !existingIds.has(id))) {
        throw new BadRequestException('Phương án không thuộc câu hỏi này');
      }
      await this.prisma.$transaction([
        this.prisma.question.update({ where: { id: questionId }, data }),
        this.prisma.questionOption.deleteMany({
          where: { questionId, id: { notIn: keep } },
        }),
        ...dto.options.map((o, position) =>
          o.id
            ? this.prisma.questionOption.update({
                where: { id: o.id },
                data: {
                  content: o.content.trim(),
                  isCorrect: o.isCorrect,
                  position,
                },
              })
            : this.prisma.questionOption.create({
                data: {
                  questionId,
                  content: o.content.trim(),
                  isCorrect: o.isCorrect,
                  position,
                },
              }),
        ),
      ]);
    }
    // Giải thích AI đã lưu dựa trên nội dung cũ (có thể cả đáp án cũ)
    await this.prisma.aiExplanation.deleteMany({ where: { questionId } });
    // Cờ rà soát dựa trên nội dung cũ: rà lại sau khi sửa
    await this.prisma.aiQuestionReview.deleteMany({ where: { questionId } });
    return this.get(actor, questionId);
  }

  /** Câu đã có lượt ôn hoặc nằm trong bài thi thì chỉ lưu trữ được, để giữ lịch sử làm bài. */
  async remove(actor: JwtPayload, questionId: string) {
    const question = await this.assertQuestion(actor, questionId);
    await this.assertNotReviewed(questionId);
    await this.assertExamsStillCovered(question);
    // Đề cố định (Exam.questionIds) không có khóa ngoại: xóa câu ở đây thì thí sinh vào thi gặp lỗi
    const fixed = await this.prisma.exam.findFirst({
      where: { questionIds: { has: questionId }, closesAt: { gt: new Date() } },
      select: { title: true },
    });
    if (fixed) {
      throw new ConflictException({
        statusCode: 409,
        code: 'QUESTION_IN_EXAM',
        message: `Câu hỏi nằm trong đề cố định của kỳ thi "${fixed.title}" chưa đóng nên không xóa được. Hãy chờ kỳ thi đóng.`,
      });
    }
    const [answered, examined] = await Promise.all([
      this.prisma.practiceAnswer.findFirst({ where: { questionId } }),
      this.prisma.attemptQuestion.findFirst({ where: { questionId } }),
    ]);
    if (answered || examined) {
      throw new ConflictException({
        statusCode: 409,
        code: 'QUESTION_IN_USE',
        message:
          'Câu hỏi đã có lượt làm bài nên không xóa được. Hãy chuyển sang lưu trữ (ARCHIVED) để không dùng nữa mà vẫn giữ lịch sử.',
      });
    }
    await this.prisma.question.delete({ where: { id: questionId } });
  }

  private async optionsChanged(
    questionId: string,
    next: { content: string; isCorrect: boolean }[],
  ) {
    const old = await this.prisma.questionOption.findMany({
      where: { questionId },
      orderBy: { position: 'asc' },
    });
    const key = (list: typeof next) =>
      JSON.stringify(list.map((o) => [o.content.trim(), o.isCorrect]));
    return key(old) !== key(next);
  }

  /** Câu kiểm tra chương của khóa đã đăng hoặc chờ duyệt: đổi nội dung phải qua bản sửa. */
  private async assertNotReviewed(questionId: string) {
    const used = await this.prisma.chapterQuestion.findFirst({
      where: {
        questionId,
        chapter: {
          course: {
            deletedAt: null,
            OR: [
              { published: true },
              { reviewStatus: { in: ['APPROVED', 'PENDING'] } },
            ],
          },
        },
      },
      select: { chapter: { select: { title: true } } },
    });
    if (used) {
      throw new ConflictException({
        statusCode: 409,
        code: 'QUESTION_IN_CHAPTER_CHECK',
        message: `Câu này nằm trong bài kiểm tra của chương "${used.chapter.title}" đã duyệt. Hãy thay câu khác trong bản sửa của khóa học và gửi duyệt trước.`,
      });
    }
  }

  // ---------- Import Excel ----------

  /**
   * Nhập theo kiểu "tất cả hoặc không": có dòng lỗi thì không nhập dòng nào
   * và trả về lỗi theo số dòng để giảng viên sửa file rồi nhập lại.
   */
  async importExcel(
    actor: JwtPayload,
    courseId: string,
    file: Express.Multer.File | undefined,
  ): Promise<ImportResult> {
    await this.assertCourse(actor, courseId);
    if (!file) throw new BadRequestException('Chưa chọn file');

    let rows;
    try {
      rows = await readQuestionRows(file.buffer);
    } catch (e) {
      if (e instanceof ImportFileError)
        throw new BadRequestException(e.message);
      throw e;
    }

    const parsed: ParsedQuestion[] = [];
    const errors: ImportResult['errors'] = [];
    for (const row of rows) {
      const result = parseRow(row.cells);
      if (result.ok) parsed.push(result.value);
      else errors.push({ row: row.rowNumber, message: result.error });
    }
    if (errors.length > 0) return { created: 0, createdTopics: [], errors };

    // Khớp chủ đề không phân biệt hoa thường; chưa có thì tạo mới
    const existing = await this.prisma.topic.findMany({ where: { courseId } });
    const topicIds = new Map(existing.map((t) => [t.name.toLowerCase(), t.id]));
    const newNames = [
      ...new Map(
        parsed
          .filter((q) => !topicIds.has(q.topicName.toLowerCase()))
          .map((q) => [q.topicName.toLowerCase(), q.topicName]),
      ).values(),
    ];

    await this.prisma.$transaction(
      async (tx) => {
        for (const name of newNames) {
          const topic = await tx.topic.create({ data: { courseId, name } });
          topicIds.set(name.toLowerCase(), topic.id);
        }
        for (const q of parsed) {
          await tx.question.create({
            data: {
              courseId,
              topicId: topicIds.get(q.topicName.toLowerCase())!,
              createdById: actor.sub,
              type: q.type,
              difficulty: q.difficulty,
              content: q.content,
              explanation: q.explanation,
              source: QuestionSource.IMPORT,
              options: {
                create: q.options.map((o, position) => ({ ...o, position })),
              },
            },
          });
        }
      },
      { timeout: 60_000 },
    );

    return { created: parsed.length, createdTopics: newNames, errors: [] };
  }

  // ---------- Kiểm tra quyền và tham chiếu ----------

  private async assertCourse(actor: JwtPayload, courseId: string) {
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

  private async assertTopic(actor: JwtPayload, topicId: string) {
    const topic = await this.prisma.topic.findUnique({
      where: { id: topicId },
    });
    if (!topic) throw new NotFoundException('Không tìm thấy chủ đề');
    await this.assertCourse(actor, topic.courseId);
    return topic;
  }

  private async assertQuestion(actor: JwtPayload, questionId: string) {
    const question = await this.prisma.question.findUnique({
      where: { id: questionId },
    });
    // Câu cá nhân của học viên: giảng viên cũng không xem/sửa được (404 để không lộ là có)
    if (!question || question.ownerId) {
      throw new NotFoundException('Không tìm thấy câu hỏi');
    }
    await this.assertCourse(actor, question.courseId);
    return question;
  }

  /**
   * Câu đang dùng sắp rời nhóm chủ đề + độ khó của nó: phần còn lại phải đủ
   * cho ma trận của mọi kỳ thi đã công bố và chưa đóng, kẻo thí sinh không vào
   * thi được.
   * shortcut: hai thao tác đúng cùng lúc có thể cùng qua kiểm tra; khóa dòng
   * khóa học trong transaction nếu nhiều người cùng sửa một ngân hàng.
   */
  private async assertExamsStillCovered(question: Question) {
    if (question.status !== QuestionStatus.ACTIVE) return;
    const { id, topicId, difficulty } = question;
    const left = await this.prisma.question.count({
      where: {
        topicId,
        difficulty,
        status: QuestionStatus.ACTIVE,
        id: { not: id },
      },
    });
    const short = await this.prisma.examRule.findMany({
      where: {
        topicId,
        difficulty,
        count: { gt: left },
        exam: { status: ExamStatus.PUBLISHED, closesAt: { gt: new Date() } },
      },
      select: { count: true, exam: { select: { title: true } } },
    });
    if (short.length > 0) {
      throw new ConflictException(
        `Không bỏ câu này khỏi nhóm được: kho chỉ còn ${left} câu cùng chủ đề và độ khó, không đủ cho kỳ thi đã công bố ` +
          short.map((r) => `"${r.exam.title}" (cần ${r.count})`).join(', '),
      );
    }
  }

  /** Chủ đề và bài học gắn với câu hỏi phải cùng khóa học. */
  private async assertRefs(
    courseId: string,
    topicId: string | undefined,
    lessonId: string | null | undefined,
  ) {
    if (topicId) {
      const topic = await this.prisma.topic.findFirst({
        where: { id: topicId, courseId },
      });
      if (!topic)
        throw new BadRequestException('Chủ đề không thuộc khóa học này');
    }
    if (lessonId) {
      const lesson = await this.prisma.lesson.findFirst({
        where: { id: lessonId, chapter: { courseId } },
      });
      if (!lesson)
        throw new BadRequestException('Bài học không thuộc khóa học này');
    }
  }
}

function assertOptions(
  type: Parameters<typeof validateOptions>[0],
  options: Pick<OptionDto, 'content' | 'isCorrect'>[],
) {
  const error = validateOptions(type, options);
  if (error) throw new BadRequestException(error);
}
