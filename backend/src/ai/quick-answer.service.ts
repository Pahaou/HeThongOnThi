import { Injectable } from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import { EnrollmentService } from '../courses/enrollment.service';
import { foldVietnamese } from '../courses/slug';
import { StatsService } from '../practice/stats.service';
import { REVEALED_ATTEMPT } from '../practice/learner-access';
import { PrismaService } from '../prisma/prisma.service';

export type QuickIntent =
  'WEAK_TOPICS' | 'WRONG_QUESTIONS' | 'STUDY_PLAN' | 'PROGRESS';

// Câu dài thường hỏi thêm ý khác: để AI trả lời
const MAX_INTENT_CHARS = 80;
// Chỉ xét các khóa vừa ôn gần đây, để người ghi danh nhiều khóa vẫn được trả lời ngay
const MAX_COURSES = 5;
const MAX_WRONG = 5;

/**
 * Nhận ra câu hỏi về việc học của chính học viên bằng quy tắc trên chữ đã bỏ dấu.
 * Không chắc thì trả null để AI trả lời như thường.
 */
export function detectIntent(message: string): QuickIntent | null {
  const s = foldVietnamese(message)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (s.length > MAX_INTENT_CHARS) return null;
  // Nêu môn cụ thể hoặc hỏi vì sao: cần câu trả lời riêng, không phải số liệu chung
  if (/\b(mon|vi sao|tai sao|giai thich|cau nay|bai nay)\b/.test(s))
    return null;
  if (
    /\bke hoach (on|hoc)\b.*\b(tuan nay|tuan toi|7 ngay)\b/.test(s) ||
    /\btuan (nay|toi)\b.*\b(on|hoc) (nhung )?gi\b/.test(s)
  )
    return 'STUDY_PLAN';
  // Các ý còn lại phải nói về chính mình ("chứng minh" không phải "mình")
  if (!/\b(em|toi|tui|(?<!chung )minh)\b/.test(s)) return null;
  // "đúng hay sai" không phải "hay sai"
  const oftenWrong =
    /(?<!dung )\b(hay|thuong|tung)( (lam|bi|tra loi))? sai\b/.test(s) ||
    /\bsai nhieu\b/.test(s);
  if (/\b(chu de|phan|chuong|kien thuc)\b/.test(s)) {
    // "yêu thích", "chủ yếu", "yếu tố"... bỏ dấu cũng thành "yeu"
    const weak =
      /(?<!\b(chu|trong|thiet|tat) )\byeu\b(?! (thich|to|cau))/.test(s) ||
      /\bkem\b/.test(s);
    if (weak || oftenWrong) return 'WEAK_TOPICS';
  }
  if (/\bdiem yeu\b/.test(s)) return 'WEAK_TOPICS';
  if (/\bso (tay )?cau sai\b/.test(s) || (/\bcau\b/.test(s) && oftenWrong))
    return 'WRONG_QUESTIONS';
  if (
    /\bda (hoc|hoan thanh|lam)( duoc| xong)? (bao nhieu|den dau|toi dau)\b/.test(
      s,
    ) ||
    /\bhoc (den|toi) dau\b/.test(s) ||
    /\btien do hoc\b/.test(s)
  )
    return 'PROGRESS';
  return null;
}

const pct = (rate: number | null) => `${Math.round((rate ?? 0) * 100)}%`;

/** Một dòng, đủ ngắn để nhận ra câu; không cắt giữa công thức $...$ */
function excerpt(content: string): string {
  const line = content.replace(/\s+/g, ' ').trim();
  if (line.length <= 140) return line;
  const cut = line.slice(0, 140);
  return `${cut.split('$').length % 2 === 0 ? cut.slice(0, cut.lastIndexOf('$')) : cut}…`;
}

interface CourseRef {
  id: string;
  slug: string;
  title: string;
}

/**
 * Trả lời ngay các câu hỏi cố định của học viên trong khung chat từ số liệu có
 * sẵn: không gọi AI, không trừ lượt. Kết quả là Markdown.
 */
@Injectable()
export class QuickAnswerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stats: StatsService,
    private readonly enrollments: EnrollmentService,
  ) {}

  /** `courseId`: khóa của trang đang mở; bỏ trống thì lấy các khóa vừa ôn gần đây. */
  answer(
    user: JwtPayload,
    intent: QuickIntent,
    courseId?: string,
  ): Promise<string> {
    switch (intent) {
      case 'WEAK_TOPICS':
        return this.weakTopics(user, courseId);
      case 'WRONG_QUESTIONS':
        return this.wrongQuestions(user, courseId);
      case 'STUDY_PLAN':
        return this.studyPlan(user, courseId);
      case 'PROGRESS':
        return this.progress(user);
    }
  }

  private async weakTopics(user: JwtPayload, courseId?: string) {
    const courses = await this.practised(user.sub, courseId);
    if (courses.length === 0)
      return 'Bạn chưa làm câu ôn tập nào nên chưa biết chủ đề nào yếu. Hãy ôn thử vài câu ở [khóa học của bạn](/my-courses).';
    const parts = await Promise.all(
      courses.map(async (c) => {
        const { byTopic } = await this.stats.overview(user, c.id);
        const topics = byTopic
          .filter((t) => t.level === 'WEAK' || t.level === 'FAIR')
          .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0));
        if (topics.length === 0) return null;
        return [
          `**[${c.title}](/courses/${c.slug}/stats)**`,
          ...topics.map(
            (t) =>
              `- ${t.name}: đúng ${t.correct}/${t.answered} câu gần nhất (${pct(t.accuracy)}), mức ${t.level === 'WEAK' ? 'yếu' : 'khá'}`,
          ),
        ].join('\n');
      }),
    );
    const shown = parts.filter((p) => p !== null);
    return shown.length
      ? `Các chủ đề bạn nên ôn thêm, yếu nhất xếp trước:\n\n${shown.join('\n\n')}`
      : 'Chưa thấy chủ đề nào yếu: các chủ đề đã ôn đều ở mức mạnh, hoặc mới làm dưới 5 câu nên chưa đủ số liệu.';
  }

  private async wrongQuestions(user: JwtPayload, courseId?: string) {
    const courses = await this.practised(user.sub, courseId);
    const books = await Promise.all(
      courses.map(async (course) => ({
        course,
        ...(await this.stats.wrongQuestions(user, course.id, false)),
      })),
    );
    const items = books
      .flatMap((b) => b.items)
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, MAX_WRONG);
    if (items.length === 0)
      return 'Sổ câu sai của bạn đang trống: chưa có câu nào làm sai mà chưa sửa được.';
    return [
      'Những câu bạn hay sai nhất và chưa làm đúng lại:',
      items
        .map(
          (i, n) =>
            `${n + 1}. ${excerpt(i.question.content)} (${i.question.topic.name}, sai ${i.wrongCount} lần)`,
        )
        .join('\n'),
      `Làm lại trong sổ câu sai: ${books
        .filter((b) => b.unresolvedCount > 0)
        .map(
          (b) =>
            `[${b.course.title}](/courses/${b.course.slug}/wrong) (${b.unresolvedCount} câu)`,
        )
        .join(', ')}`,
    ].join('\n\n');
  }

  /** Kế hoạch theo quy tắc: sửa câu sai, ôn chủ đề yếu xen bài chưa học, cuối tuần thi thử. */
  private async studyPlan(user: JwtPayload, courseId?: string) {
    const [course] = await this.practised(user.sub, courseId);
    const target: CourseRef | undefined =
      course ??
      (await this.enrollments.myCourses(user.sub)).find(
        (c) => !courseId || c.id === courseId,
      );
    if (!target)
      return 'Bạn chưa ghi danh khóa nào. Hãy chọn một [khóa học](/courses) rồi mình lập kế hoạch ôn cho bạn.';
    const [{ byTopic }, wrong, lessons, mocks] = await Promise.all([
      this.stats.overview(user, target.id),
      this.stats.unresolvedWrongIds(user.sub, target.id),
      this.prisma.lesson.findMany({
        where: {
          chapter: { courseId: target.id },
          progress: {
            none: {
              completedAt: { not: null },
              enrollment: { userId: user.sub },
            },
          },
        },
        orderBy: [{ chapter: { position: 'asc' } }, { position: 'asc' }],
        take: 3,
        select: { id: true, title: true },
      }),
      this.prisma.examBlueprint.count({
        where: { courseId: target.id, published: true },
      }),
    ]);
    const base = `/courses/${target.slug}`;
    const weak = byTopic
      .filter((t) => t.level === 'WEAK' || t.level === 'FAIR')
      .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))
      .slice(0, 2);
    const tasks = [
      ...(wrong.length
        ? [`Làm lại ${wrong.length} câu trong [sổ câu sai](${base}/wrong)`]
        : []),
      ...[0, 1, 2].flatMap((i) => [
        ...(weak[i]
          ? [
              `[Ôn chủ đề](${base}/practice) ${weak[i].name} (đang đúng ${pct(weak[i].accuracy)})`,
            ]
          : []),
        ...(lessons[i]
          ? [
              `Học bài [${lessons[i].title}](/learn/${target.slug}/${lessons[i].id})`,
            ]
          : []),
      ]),
      mocks
        ? `Làm một [đề thi thử](${base}/practice) để kiểm tra lại`
        : `[Ôn tập](${base}/practice) trộn mọi chủ đề để kiểm tra lại`,
    ];
    const day = (i: number) =>
      new Date(Date.now() + i * 86_400_000).toLocaleDateString('vi-VN', {
        weekday: 'long',
        day: 'numeric',
        month: 'numeric',
        timeZone: 'Asia/Ho_Chi_Minh',
      });
    return [
      `Kế hoạch ôn 7 ngày tới cho khóa **[${target.title}](${base})**:`,
      tasks.map((t, i) => `- **${day(i)}**: ${t}`).join('\n'),
      ...(tasks.length < 7
        ? ['Các ngày còn lại dành để làm lại những câu vừa sai.']
        : []),
    ].join('\n\n');
  }

  private async progress(user: JwtPayload) {
    const where = {
      attempt: { userId: user.sub, ...REVEALED_ATTEMPT },
      isCorrect: { not: null },
      question: { ownerId: null },
    };
    const [courses, answered, correct] = await Promise.all([
      this.enrollments.myCourses(user.sub),
      this.prisma.practiceAnswer.count({ where }),
      this.prisma.practiceAnswer.count({
        where: { ...where, isCorrect: true },
      }),
    ]);
    if (courses.length === 0)
      return 'Bạn chưa ghi danh khóa nào. Xem danh sách [khóa học](/courses) để bắt đầu.';
    const done = courses.reduce((s, c) => s + c.completedLessons, 0);
    const total = courses.reduce((s, c) => s + c.totalLessons, 0);
    const started = courses.filter((c) => c.completedLessons > 0);
    return [
      `Bạn đã học xong **${done}/${total} bài** trong ${courses.length} khóa và trả lời **${answered} câu** ôn tập${answered ? ` (đúng ${pct(correct / answered)})` : ''}.`,
      ...(started.length
        ? [
            started
              .slice(0, MAX_COURSES)
              .map(
                (c) =>
                  `- [${c.title}](/courses/${c.slug}): ${c.completedLessons}/${c.totalLessons} bài (${c.progressPercent}%)`,
              )
              .join('\n'),
          ]
        : []),
      'Xem đủ ở [Khóa học của tôi](/my-courses).',
    ].join('\n\n');
  }

  /** Khóa còn học được mà học viên đã từng ôn, mới ôn xếp trước. */
  private async practised(
    userId: string,
    courseId?: string,
  ): Promise<CourseRef[]> {
    const recent = await this.prisma.practiceAttempt.groupBy({
      by: ['courseId'],
      where: {
        userId,
        courseId,
        course: { published: true, enrollments: { some: { userId } } },
      },
      _max: { startedAt: true },
      orderBy: { _max: { startedAt: 'desc' } },
      take: MAX_COURSES,
    });
    const ids = recent.map((r) => r.courseId);
    const courses = await this.prisma.course.findMany({
      where: { id: { in: ids } },
      select: { id: true, slug: true, title: true },
    });
    return courses.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  }
}
