import { fillChapterQuestions } from './fill-chapter-questions';
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  Difficulty,
  LessonType,
  PrismaClient,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function upsertUser(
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

async function seedDemoCourse(instructorId: string) {
  const slug = 'nhap-mon-lap-trinh-web';
  if (await prisma.course.findUnique({ where: { slug } })) return;

  await prisma.course.create({
    data: {
      slug,
      instructorId,
      title: 'Nhập môn lập trình Web',
      description:
        'Khóa học mẫu: HTML, CSS và JavaScript cơ bản để dựng trang web đầu tiên.',
      published: true,
      chapters: {
        create: [
          {
            title: 'Làm quen với Web',
            position: 0,
            lessons: {
              create: [
                {
                  type: LessonType.READING,
                  title: 'Web hoạt động như thế nào?',
                  position: 0,
                  durationSec: 600,
                  content: [
                    '## Trình duyệt và máy chủ',
                    '',
                    'Khi bạn gõ một địa chỉ, trình duyệt gửi **HTTP request** tới máy chủ và nhận về HTML, CSS, JavaScript.',
                    '',
                    '- **HTML**: cấu trúc nội dung',
                    '- **CSS**: trình bày',
                    '- **JavaScript**: tương tác',
                  ].join('\n'),
                },
                {
                  type: LessonType.VIDEO,
                  title: 'Video mẫu: trình phát bài giảng',
                  position: 1,
                  durationSec: 60,
                  videoUrl:
                    'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4',
                  content:
                    'Bài video có thể dùng link YouTube hoặc file .mp4. Sau bài này, thử viết một trang HTML có tiêu đề và đoạn văn.',
                },
              ],
            },
          },
          {
            title: 'CSS cơ bản',
            position: 1,
            lessons: {
              create: [
                {
                  type: LessonType.READING,
                  title: 'Bộ chọn và hộp (box model)',
                  position: 0,
                  durationSec: 900,
                  content: [
                    '## Bộ chọn',
                    '',
                    '```css',
                    'h1 { color: navy; }',
                    '.note { padding: 12px; }',
                    '```',
                    '',
                    'Mỗi phần tử là một hộp gồm `content`, `padding`, `border`, `margin`.',
                  ].join('\n'),
                },
              ],
            },
          },
        ],
      },
    },
  });
  console.log(`Khóa học mẫu: /courses/${slug}`);
}

async function seedJsCourse(instructorId: string) {
  const slug = 'javascript-co-ban';
  if (await prisma.course.findUnique({ where: { slug } })) return;

  await prisma.course.create({
    data: {
      slug,
      instructorId,
      title: 'JavaScript cơ bản',
      description:
        'Khóa học mẫu: biến, hàm và thao tác với trang web bằng JavaScript.',
      published: true,
      chapters: {
        create: [
          {
            title: 'Ngôn ngữ JavaScript',
            position: 0,
            lessons: {
              create: [
                {
                  type: LessonType.READING,
                  title: 'Biến và kiểu dữ liệu',
                  position: 0,
                  durationSec: 720,
                  content: [
                    '## Khai báo biến',
                    '',
                    '```js',
                    "const name = 'HTON';",
                    'let score = 0;',
                    'score += 10;',
                    '```',
                    '',
                    'Dùng `const` cho giá trị không gán lại, `let` cho giá trị thay đổi.',
                  ].join('\n'),
                },
                {
                  type: LessonType.READING,
                  title: 'Hàm',
                  position: 1,
                  durationSec: 600,
                  content: [
                    '## Khai báo hàm',
                    '',
                    '```js',
                    'const add = (a, b) => a + b;',
                    'console.log(add(2, 3)); // 5',
                    '```',
                  ].join('\n'),
                },
              ],
            },
          },
          {
            title: 'JavaScript và trang web',
            position: 1,
            lessons: {
              create: {
                type: LessonType.READING,
                title: 'Thao tác DOM',
                position: 0,
                durationSec: 900,
                content: [
                  '## Chọn và sửa phần tử',
                  '',
                  '```js',
                  "document.querySelector('h1').textContent = 'Xin chào';",
                  '```',
                ].join('\n'),
              },
            },
          },
        ],
      },
    },
  });
  console.log(`Khóa học mẫu: /courses/${slug}`);
}

async function seedDemoPath(createdById: string) {
  const slug = 'lap-trinh-web-tu-con-so-0';
  if (await prisma.learningPath.findUnique({ where: { slug } })) return;

  const courses = await prisma.course.findMany({
    where: { slug: { in: ['nhap-mon-lap-trinh-web', 'javascript-co-ban'] } },
    select: { id: true, slug: true },
  });
  const order = ['nhap-mon-lap-trinh-web', 'javascript-co-ban'];
  courses.sort((a, b) => order.indexOf(a.slug) - order.indexOf(b.slug));

  await prisma.learningPath.create({
    data: {
      slug,
      createdById,
      title: 'Lập trình Web từ con số 0',
      description:
        'Lộ trình mẫu: bắt đầu từ HTML/CSS rồi tới JavaScript để tự dựng trang web.',
      published: true,
      courses: {
        create: courses.map((c, position) => ({ courseId: c.id, position })),
      },
    },
  });
  console.log(`Lộ trình mẫu: /paths/${slug}`);
}

type SeedQuestion = [
  topic: string,
  type: QuestionType,
  difficulty: Difficulty,
  content: string,
  options: string[],
  correct: number[],
  explanation: string,
];

const { SINGLE, MULTIPLE, TRUE_FALSE } = QuestionType;
const { EASY, MEDIUM, HARD } = Difficulty;

const WEB_QUESTIONS: SeedQuestion[] = [
  [
    'HTML',
    SINGLE,
    EASY,
    'Thẻ nào dùng để tạo liên kết?',
    ['<a>', '<link>', '<href>', '<url>'],
    [0],
    'Thẻ <a> với thuộc tính href tạo liên kết; <link> dùng để nạp CSS.',
  ],
  [
    'HTML',
    SINGLE,
    EASY,
    'Tiêu đề lớn nhất trong HTML là thẻ nào?',
    ['<h1>', '<h6>', '<head>', '<title>'],
    [0],
    'Có 6 cấp tiêu đề, <h1> là lớn nhất.',
  ],
  [
    'HTML',
    MULTIPLE,
    MEDIUM,
    'Những thẻ nào là thẻ ngữ nghĩa (semantic)?',
    ['<article>', '<nav>', '<div>', '<span>'],
    [0, 1],
    '<div> và <span> không mang ý nghĩa nội dung.',
  ],
  [
    'HTML',
    TRUE_FALSE,
    EASY,
    'Thẻ <img> cần có thẻ đóng </img>.',
    ['Đúng', 'Sai'],
    [1],
    '<img> là thẻ rỗng, không có thẻ đóng.',
  ],
  [
    'HTML',
    SINGLE,
    HARD,
    'Thuộc tính nào giúp trình đọc màn hình mô tả ảnh?',
    ['alt', 'title', 'src', 'aria-hidden'],
    [0],
    'alt là văn bản thay thế cho ảnh.',
  ],
  [
    'CSS',
    SINGLE,
    EASY,
    'Thuộc tính nào đổi màu chữ?',
    ['color', 'font-color', 'text-color', 'background'],
    [0],
    '',
  ],
  [
    'CSS',
    SINGLE,
    MEDIUM,
    'Thứ tự các lớp trong box model từ trong ra ngoài là?',
    [
      'content, padding, border, margin',
      'content, margin, border, padding',
      'padding, content, border, margin',
      'margin, border, padding, content',
    ],
    [0],
    '',
  ],
  [
    'CSS',
    MULTIPLE,
    MEDIUM,
    'Những giá trị nào hợp lệ cho thuộc tính display?',
    ['flex', 'grid', 'block', 'center'],
    [0, 1, 2],
    'center là giá trị của text-align/justify-content, không phải display.',
  ],
  [
    'CSS',
    TRUE_FALSE,
    MEDIUM,
    'Bộ chọn #id có độ ưu tiên cao hơn bộ chọn .class.',
    ['Đúng', 'Sai'],
    [0],
    '',
  ],
  [
    'CSS',
    SINGLE,
    HARD,
    'position: sticky bám theo phần tử nào khi cuộn?',
    [
      'Phần tử cha gần nhất có thể cuộn',
      'Luôn là cửa sổ trình duyệt',
      'Phần tử có position: relative gần nhất',
      'Thẻ body',
    ],
    [0],
    '',
  ],
  [
    'HTTP',
    SINGLE,
    EASY,
    'Mã trạng thái nào nghĩa là không tìm thấy?',
    ['404', '200', '500', '301'],
    [0],
    '',
  ],
  [
    'HTTP',
    MULTIPLE,
    HARD,
    'Những phương thức HTTP nào là idempotent?',
    ['GET', 'PUT', 'DELETE', 'POST'],
    [0, 1, 2],
    'Gửi lại POST có thể tạo thêm bản ghi, nên không idempotent.',
  ],
  [
    'HTTP',
    TRUE_FALSE,
    EASY,
    'HTTPS mã hóa dữ liệu giữa trình duyệt và máy chủ.',
    ['Đúng', 'Sai'],
    [0],
    '',
  ],
  [
    'HTTP',
    SINGLE,
    EASY,
    'Khi bạn gõ một địa chỉ web, trình duyệt gửi gì tới máy chủ?',
    ['Một HTTP request', 'Một file CSS', 'Một email', 'Một thẻ HTML'],
    [0],
    'Trình duyệt gửi HTTP request, máy chủ trả về HTML, CSS, JavaScript.',
  ],
  [
    'HTTP',
    SINGLE,
    EASY,
    'Trên một trang web, JavaScript đảm nhận phần nào?',
    [
      'Tương tác',
      'Cấu trúc nội dung',
      'Trình bày màu sắc, bố cục',
      'Lưu trữ cơ sở dữ liệu',
    ],
    [0],
    'HTML: cấu trúc, CSS: trình bày, JavaScript: tương tác.',
  ],
];

/** Chủ đề → bài học chứa kiến thức đó (câu hỏi ôn tập cuối bài) */
const WEB_LESSONS: Record<string, string> = {
  HTTP: 'Web hoạt động như thế nào?',
  HTML: 'Video mẫu: trình phát bài giảng',
  CSS: 'Bộ chọn và hộp (box model)',
};

const JS_QUESTIONS: SeedQuestion[] = [
  [
    'Biến',
    SINGLE,
    EASY,
    'Từ khóa nào khai báo biến không được gán lại giá trị?',
    ['const', 'let', 'var', 'static'],
    [0],
    'const không cho gán lại; let cho phép gán lại.',
  ],
  [
    'Biến',
    SINGLE,
    EASY,
    'typeof 42 trả về gì?',
    ["'number'", "'integer'", "'string'", "'float'"],
    [0],
    'JavaScript dùng chung kiểu number cho số nguyên và số thực.',
  ],
  [
    'Biến',
    TRUE_FALSE,
    EASY,
    'Sau let score = 0; score += 10; thì score bằng 10.',
    ['Đúng', 'Sai'],
    [0],
    'score += 10 nghĩa là score = score + 10.',
  ],
  [
    'Biến',
    MULTIPLE,
    MEDIUM,
    'Những giá trị nào là falsy (coi như false trong if)?',
    ['0', "''", 'null', "'false'"],
    [0, 1, 2],
    "'false' là chuỗi khác rỗng nên vẫn là truthy.",
  ],
  [
    'Biến',
    SINGLE,
    HARD,
    "Kết quả của '5' + 3 là gì?",
    ["'53'", '8', 'NaN', 'Báo lỗi'],
    [0],
    'Có một vế là chuỗi thì + nối chuỗi.',
  ],
  [
    'Hàm',
    SINGLE,
    EASY,
    'Với const add = (a, b) => a + b; thì add(2, 3) trả về gì?',
    ['5', '23', 'undefined', 'Báo lỗi'],
    [0],
    'Hàm mũi tên một dòng tự trả về giá trị biểu thức a + b.',
  ],
  [
    'Hàm',
    TRUE_FALSE,
    EASY,
    'Hàm không có lệnh return thì trả về undefined.',
    ['Đúng', 'Sai'],
    [0],
    '',
  ],
  [
    'Hàm',
    SINGLE,
    MEDIUM,
    'Dòng nào khai báo đúng một hàm mũi tên (arrow function)?',
    [
      'const f = (x) => x * 2',
      'function => f(x)',
      'const f = function => x * 2',
      'arrow f(x) { }',
    ],
    [0],
    '',
  ],
  [
    'Hàm',
    MULTIPLE,
    MEDIUM,
    'Những cách nào khai báo được hàm trong JavaScript?',
    [
      'function f() {}',
      'const f = function () {}',
      'const f = () => {}',
      'def f():',
    ],
    [0, 1, 2],
    'def là cú pháp của Python.',
  ],
  [
    'Hàm',
    SINGLE,
    HARD,
    'Với function f(a, b = 2) { return a + b } thì f(1) trả về gì?',
    ['3', 'NaN', '1', 'undefined'],
    [0],
    'Không truyền b thì b nhận giá trị mặc định 2.',
  ],
  [
    'DOM',
    SINGLE,
    EASY,
    "document.querySelector('h1') trả về gì?",
    [
      'Phần tử h1 đầu tiên trong trang',
      'Tất cả phần tử h1',
      'Chữ bên trong thẻ h1',
      'Số lượng thẻ h1',
    ],
    [0],
    'Muốn lấy tất cả thì dùng querySelectorAll.',
  ],
  [
    'DOM',
    SINGLE,
    EASY,
    'Thuộc tính nào đổi chữ bên trong một phần tử?',
    ['textContent', 'innerStyle', 'src', 'href'],
    [0],
    '',
  ],
  [
    'DOM',
    TRUE_FALSE,
    MEDIUM,
    'querySelector không tìm thấy phần tử nào thì trả về null.',
    ['Đúng', 'Sai'],
    [0],
    '',
  ],
  [
    'DOM',
    SINGLE,
    MEDIUM,
    'Cách nào gắn xử lý sự kiện click cho một nút?',
    [
      "button.addEventListener('click', fn)",
      "button.on('click', fn)",
      'button.click = fn()',
      "button.listen('click', fn)",
    ],
    [0],
    '',
  ],
  [
    'DOM',
    MULTIPLE,
    HARD,
    'Những hàm nào dùng để chọn phần tử trong DOM?',
    [
      'document.getElementById',
      'document.querySelector',
      'document.querySelectorAll',
      'document.selectElement',
    ],
    [0, 1, 2],
    'document.selectElement không tồn tại.',
  ],
];

const JS_LESSONS: Record<string, string> = {
  Biến: 'Biến và kiểu dữ liệu',
  Hàm: 'Hàm',
  DOM: 'Thao tác DOM',
};

/**
 * Ngân hàng câu hỏi mẫu, mỗi câu gắn với bài học để làm câu hỏi ôn tập cuối bài.
 * Câu đã có (cùng nội dung) thì chỉ gắn bài nếu đang trống, không ghi đè chỉnh sửa của giảng viên.
 */
async function seedQuestions(
  slug: string,
  questions: SeedQuestion[],
  lessonOfTopic: Record<string, string>,
  createdById: string,
) {
  const course = await prisma.course.findUnique({
    where: { slug },
    select: {
      id: true,
      chapters: { select: { lessons: { select: { id: true, title: true } } } },
    },
  });
  if (!course) return;
  const lessonIds = new Map(
    course.chapters.flatMap((c) => c.lessons).map((l) => [l.title, l.id]),
  );

  const topicIds = new Map<string, string>();
  for (const name of new Set(questions.map((q) => q[0]))) {
    const topic =
      (await prisma.topic.findFirst({
        where: { courseId: course.id, name },
      })) ??
      (await prisma.topic.create({ data: { courseId: course.id, name } }));
    topicIds.set(name, topic.id);
  }

  let created = 0;
  for (const [
    topic,
    type,
    difficulty,
    content,
    options,
    correct,
    explanation,
  ] of questions) {
    const lessonId = lessonIds.get(lessonOfTopic[topic]) ?? null;
    const existing = await prisma.question.findFirst({
      where: { courseId: course.id, ownerId: null, content },
      select: { id: true, lessonId: true },
    });
    if (existing) {
      if (!existing.lessonId && lessonId)
        await prisma.question.update({
          where: { id: existing.id },
          data: { lessonId },
        });
      continue;
    }
    await prisma.question.create({
      data: {
        courseId: course.id,
        topicId: topicIds.get(topic)!,
        lessonId,
        createdById,
        type,
        difficulty,
        content,
        explanation,
        options: {
          create: options.map((o, position) => ({
            content: o,
            isCorrect: correct.includes(position),
            position,
          })),
        },
      },
    });
    created++;
  }
  if (created) console.log(`Câu hỏi mẫu ${slug}: thêm ${created} câu`);
}

/** Đề thi thử mẫu: 6 câu trong 10 phút, đủ câu trong kho mẫu ở trên. */
async function seedDemoBlueprint() {
  const course = await prisma.course.findUnique({
    where: { slug: 'nhap-mon-lap-trinh-web' },
    include: { topics: true, blueprints: { select: { id: true } } },
  });
  if (!course || course.blueprints.length > 0) return;
  const topic = (name: string) => course.topics.find((t) => t.name === name);
  const html = topic('HTML');
  const css = topic('CSS');
  const http = topic('HTTP');
  if (!html || !css || !http) return;

  await prisma.examBlueprint.create({
    data: {
      courseId: course.id,
      title: 'Thi thử: Nhập môn lập trình Web',
      durationSec: 10 * 60,
      published: true,
      rules: {
        create: [
          { topicId: html.id, difficulty: EASY, count: 2 },
          { topicId: css.id, difficulty: MEDIUM, count: 2 },
          { topicId: http.id, difficulty: EASY, count: 2 },
        ],
      },
    },
  });
  console.log('Đề thi thử mẫu: 6 câu, 10 phút');
}

const DEMO_EXAM_TITLE = 'Thi giữa kỳ (mẫu)';

/**
 * Kỳ thi mẫu đang mở (từ 1 giờ trước tới 7 ngày sau), học viên mẫu là thí sinh.
 * Chạy lại seed thì tạo lại từ đầu (xóa bài làm cũ) để demo luôn có kỳ thi mới; kỳ thi khác giữ nguyên.
 */
async function seedDemoExam(createdById: string, studentId: string) {
  const course = await prisma.course.findUnique({
    where: { slug: 'nhap-mon-lap-trinh-web' },
    include: { blueprints: { include: { rules: true } } },
  });
  const blueprint = course?.blueprints[0];
  if (!course || !blueprint) return;
  await prisma.exam.deleteMany({
    where: { courseId: course.id, title: DEMO_EXAM_TITLE },
  });

  const now = Date.now();
  await prisma.exam.create({
    data: {
      courseId: course.id,
      createdById,
      title: DEMO_EXAM_TITLE,
      opensAt: new Date(now - 60 * 60 * 1000),
      closesAt: new Date(now + 7 * 24 * 60 * 60 * 1000),
      durationSec: 15 * 60,
      status: 'PUBLISHED',
      rules: {
        create: blueprint.rules.map(({ topicId, difficulty, count }) => ({
          topicId,
          difficulty,
          count,
        })),
      },
      candidates: { create: { userId: studentId } },
    },
  });
  console.log('Kỳ thi mẫu: mở 7 ngày, thí sinh hv@hton.local');
}

// ---------- GĐ7: dữ liệu mẫu cho các tính năng AI ----------

const PERSONAL_SET_TITLE = 'Bộ câu mẫu (AI tạo)';
const AI_MOCK_TITLE = 'Đề AI: 3 câu HTML và HTTP (mẫu)';
const CLOSED_EXAM_TITLE = 'Kiểm tra 15 phút (đã đóng, mẫu)';

/**
 * Học viên mẫu: ghi danh khóa web, một bộ câu cá nhân do AI tạo, một lượt đề
 * thi thử AI đã nộp (để demo nhận xét + kế hoạch 7 ngày), một kỳ thi đã đóng
 * và đã chấm (để demo tóm tắt kết quả lớp). Chạy lại seed thì tạo lại.
 */
async function seedAiDemo(instructorId: string, studentId: string) {
  const course = await prisma.course.findUnique({
    where: { slug: 'nhap-mon-lap-trinh-web' },
    include: {
      topics: true,
      questions: {
        where: { status: 'ACTIVE', ownerId: null },
        orderBy: { createdAt: 'asc' },
        include: { options: { orderBy: { position: 'asc' } } },
      },
      chapters: { include: { lessons: { orderBy: { position: 'asc' } } } },
    },
  });
  const http = course?.topics.find((t) => t.name === 'HTTP');
  if (!course || !http || course.questions.length < 3) return;
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId: studentId, courseId: course.id } },
    update: {},
    create: { userId: studentId, courseId: course.id },
  });

  // Bộ câu cá nhân: chỉ học viên này thấy, nhãn "AI tạo – chưa kiểm duyệt"
  const oldSet = { ownerId: studentId, title: PERSONAL_SET_TITLE };
  await prisma.practiceAnswer.deleteMany({
    where: { question: { set: oldSet } },
  });
  await prisma.questionSet.deleteMany({ where: oldSet });
  const lesson = course.chapters.flatMap((c) => c.lessons)[0];
  const personal: [string, string[], number, string][] = [
    [
      'HTTP là giao thức hoạt động theo mô hình nào?',
      ['Yêu cầu – phản hồi', 'Ngang hàng', 'Phát quảng bá'],
      0,
      'Trình duyệt gửi yêu cầu HTTP, máy chủ trả về phản hồi.',
    ],
    [
      'Máy chủ web trả về những gì để trình duyệt hiển thị trang?',
      ['HTML, CSS và JavaScript', 'Chỉ ảnh', 'Chỉ cơ sở dữ liệu'],
      0,
      'Máy chủ trả về HTML, CSS và JavaScript.',
    ],
    [
      'Trình duyệt dùng gì để tìm địa chỉ máy chủ từ tên miền?',
      ['DNS', 'FTP', 'SMTP'],
      0,
      'Tên miền được phân giải ra địa chỉ IP qua DNS.',
    ],
  ];
  await prisma.questionSet.create({
    data: {
      ownerId: studentId,
      courseId: course.id,
      lessonId: lesson?.id,
      title: PERSONAL_SET_TITLE,
      questions: {
        create: personal.map(([content, options, correct, excerpt]) => ({
          courseId: course.id,
          topicId: http.id,
          lessonId: lesson?.id,
          createdById: studentId,
          ownerId: studentId,
          status: 'PERSONAL',
          source: 'AI',
          type: SINGLE,
          difficulty: EASY,
          content,
          sourceExcerpt: excerpt,
          options: {
            create: options.map((o, position) => ({
              content: o,
              isCorrect: position === correct,
              position,
            })),
          },
        })),
      },
    },
  });

  // Đề thi thử AI đã nộp: 3 câu ngân hàng, đúng 2
  await prisma.practiceAttempt.deleteMany({
    where: { userId: studentId, title: AI_MOCK_TITLE },
  });
  const picked = course.questions.slice(0, 3);
  const correctIds = (q: (typeof picked)[number]) =>
    q.options.filter((o) => o.isCorrect).map((o) => o.id);
  const startedAt = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await prisma.practiceAttempt.create({
    data: {
      userId: studentId,
      courseId: course.id,
      mode: 'MOCK',
      title: AI_MOCK_TITLE,
      startedAt,
      deadlineAt: new Date(startedAt.getTime() + 10 * 60 * 1000),
      submittedAt: new Date(startedAt.getTime() + 6 * 60 * 1000),
      totalCount: 3,
      correctCount: 2,
      score: 6.67,
      spec: {
        source: 'AI',
        request: '3 câu HTML và HTTP, 10 phút, dễ',
        includePersonal: false,
        rules: [],
      },
      answers: {
        create: picked.map((q, position) => {
          const right = position < 2;
          return {
            questionId: q.id,
            position,
            optionOrder: q.options.map((o) => o.id),
            selectedOptionIds: right
              ? correctIds(q)
              : [q.options.find((o) => !o.isCorrect)!.id],
            isCorrect: right,
            answeredAt: new Date(
              startedAt.getTime() + (position + 1) * 60 * 1000,
            ),
          };
        }),
      },
    },
  });

  // Kỳ thi đã đóng và đã chấm: học viên mẫu đúng 1/3
  await prisma.exam.deleteMany({
    where: { courseId: course.id, title: CLOSED_EXAM_TITLE },
  });
  const closedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await prisma.exam.create({
    data: {
      courseId: course.id,
      createdById: instructorId,
      title: CLOSED_EXAM_TITLE,
      opensAt: new Date(closedAt.getTime() - 60 * 60 * 1000),
      closesAt: closedAt,
      durationSec: 15 * 60,
      status: 'PUBLISHED',
      candidates: {
        create: {
          userId: studentId,
          attempt: {
            create: {
              status: 'GRADED',
              startedAt: new Date(closedAt.getTime() - 50 * 60 * 1000),
              deadlineAt: new Date(closedAt.getTime() - 35 * 60 * 1000),
              submittedAt: new Date(closedAt.getTime() - 40 * 60 * 1000),
              gradedAt: new Date(closedAt.getTime() - 40 * 60 * 1000),
              totalCount: 3,
              correctCount: 1,
              score: 3.33,
              questions: {
                create: picked.map((q, position) => ({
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
                  selectedOptionIds:
                    position === 0
                      ? correctIds(q)
                      : [q.options.find((o) => !o.isCorrect)!.id],
                  isCorrect: position === 0,
                })),
              },
            },
          },
        },
      },
    },
  });
  console.log(
    'Dữ liệu AI mẫu: ghi danh hv, bộ câu cá nhân, đề thi thử AI đã nộp, kỳ thi đã đóng',
  );
}

/**
 * Banner mặc định cho máy mới; logo dùng bản có sẵn trong giao diện. Đã có cấu hình
 * (admin chỉnh ở trang Giao diện) thì giữ nguyên, trừ logo và khẩu hiệu do bản seed cũ
 * cài thì gỡ. Ảnh chép vào UPLOAD_DIR/site như ảnh admin tải lên.
 */
async function seedSiteSettings() {
  const assets = resolve('prisma/seed-assets/site');
  const dir = resolve(process.env.UPLOAD_DIR ?? 'uploads', 'site');
  const site = await prisma.siteSetting.findUnique({ where: { id: 1 } });
  if (site) {
    if (!site.logoKey || site.slogan !== 'Luyện đề chăm, thi đỗ dễ') return;
    const oldLogo = await readFile(resolve(assets, 'logo.png'));
    const logo = await readFile(resolve(dir, site.logoKey)).catch(() => null);
    if (!logo?.equals(oldLogo)) return;
    await prisma.siteSetting.update({
      where: { id: 1 },
      data: { logoKey: null, slogan: '' },
    });
    console.log('Giao diện: đã gỡ logo và khẩu hiệu cũ');
    return;
  }
  await mkdir(dir, { recursive: true });
  const install = async (file: string) => {
    const name = `${randomUUID()}.png`;
    await copyFile(resolve(assets, file), resolve(dir, name));
    return name;
  };
  const banners = [
    ['banner-1-khoa-hoc.png', '/courses'],
    ['banner-2-lo-trinh.png', '/paths'],
    ['banner-3-thi-thu.png', '/register'],
    ['banner-4-tro-ly-ai.png', '/courses'],
  ];
  await prisma.siteSetting.create({
    data: {
      id: 1,
      banners: await Promise.all(
        banners.map(async ([file, link]) => ({
          image: await install(file),
          link,
        })),
      ),
    },
  });
  console.log('Giao diện mẫu: 4 banner');
}

async function main() {
  const adminEmail = (
    process.env.ADMIN_EMAIL ?? 'admin123@gmail.com'
  ).toLowerCase();
  await upsertUser(
    adminEmail,
    process.env.ADMIN_PASSWORD ?? 'Admin123',
    'Admin',
    Role.ADMIN,
  );
  console.log(`Admin: ${adminEmail}`);

  const instructor = await upsertUser(
    'gv@hton.local',
    'Giangvien@123',
    'Giảng viên mẫu',
    Role.INSTRUCTOR,
  );
  console.log('Giảng viên mẫu: gv@hton.local');
  // Giảng viên của nhóm. Mật khẩu mặc định giống giảng viên mẫu; máy đã có tài khoản thì giữ nguyên mật khẩu cũ
  await upsertUser(
    'nhi1512@gmail.com',
    'Giangvien@123',
    'Ngô Thị Tuyết Nhi',
    Role.INSTRUCTOR,
  );
  await seedSiteSettings();
  await seedDemoCourse(instructor.id);
  await seedJsCourse(instructor.id);
  await seedDemoPath(instructor.id);
  await seedQuestions(
    'nhap-mon-lap-trinh-web',
    WEB_QUESTIONS,
    WEB_LESSONS,
    instructor.id,
  );
  await seedQuestions(
    'javascript-co-ban',
    JS_QUESTIONS,
    JS_LESSONS,
    instructor.id,
  );
  await seedDemoBlueprint();

  const student = await upsertUser(
    'hv@hton.local',
    'Hocvien@123',
    'Học viên mẫu',
    Role.STUDENT,
  );
  console.log('Học viên mẫu: hv@hton.local');
  await seedDemoExam(instructor.id, student.id);
  await seedAiDemo(instructor.id, student.id);
  await fillChapterQuestions(prisma);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
