/**
 * Dựng bộ dữ liệu chuẩn hóa cho seed (cần mạng và AI; chỉ chạy khi làm mới):
 *   dữ liệu thô (scripts/data/raw) → làm sạch → AI phân loại chương/độ khó
 *   → bài đọc Wikipedia → đề ôn, kỳ thi → prisma/dataset/<slug>.json + BAO-CAO.md
 *
 *   npx ts-node scripts/dataset/build.ts               # mọi khóa
 *   npx ts-node scripts/dataset/build.ts lich-su-thpt  # một khóa
 * AI theo .env như backend (GEMINI_API_KEY).
 */
import 'dotenv/config';
import type { ConfigService } from '@nestjs/config';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { GeminiAiClient, type AiClient } from '../../src/ai/ai-client';
import { normalizeContent } from '../../src/questions/normalize';
import { allocate, type Cell, type Rule } from './blueprint';
import { classifyCourse, type Difficulty } from './classify';
import { cleanQuestion, type CleanQuestion } from './clean';
import { COURSES, PATH, type CoursePlan } from './courses';
import { wikiLesson } from './wiki';

export const OUT = join(__dirname, '..', '..', 'prisma', 'dataset');
const VIDEOS = join(__dirname, 'videos.json');
export const GENERAL_TOPIC = 'Tổng hợp';
// Đề thật thành kỳ thi khi còn ≥ 90% số câu sau làm sạch (không nhất thiết đủ đề:
// thiếu câu thì tên kỳ thi ghi rõ "(giữ/gốc câu)")
const EXAM_MIN_RATIO = 0.9;
const DIFFICULTIES: Difficulty[] = ['EASY', 'MEDIUM', 'HARD'];

export interface DatasetLesson {
  type: 'READING' | 'VIDEO';
  title: string;
  content: string;
  videoUrl?: string;
  durationSec?: number;
}
export interface DatasetQuestion {
  ref: string;
  topic: string;
  /** Tên bài học liên quan (trong cùng khóa), null nếu không gắn */
  lesson: string | null;
  difficulty: Difficulty;
  content: string;
  options: { content: string; isCorrect: boolean }[];
  explanation: string;
  source: string;
}
export interface DatasetExam {
  title: string;
  durationSec: number;
  /** OPEN: đang mở cho thí sinh; CLOSED: đã kết thúc, có bài làm mẫu đã chấm */
  kind: 'OPEN' | 'CLOSED';
  rules: Rule[];
}
export interface DatasetCourse {
  slug: string;
  title: string;
  description: string;
  /** Cấp học; bỏ trống thì khóa *-thpt là THPT, còn lại là khóa khác */
  level?: 'THCS' | 'THPT';
  chapters: { title: string; lessons: DatasetLesson[] }[];
  topics: string[];
  questions: DatasetQuestion[];
  blueprints: { title: string; durationSec: number; rules: Rule[] }[];
  exams: DatasetExam[];
}

interface VideoEntry {
  course: string;
  chapter: string;
  title: string;
  url: string;
  durationSec?: number;
}

function client(): AiClient {
  const config = {
    get: (k: string) => process.env[k],
  } as unknown as ConfigService;
  const ai = new GeminiAiClient(config);
  // Không dừng: câu đã có trong cache vẫn dựng được, câu mới vào "Tổng hợp"
  if (!ai.available) console.warn('AI chưa được bật (thiếu GEMINI_API_KEY?)');
  return ai;
}

function cellsOf(questions: DatasetQuestion[], topics: string[]): Cell[] {
  return topics.flatMap((topic) =>
    DIFFICULTIES.map((difficulty) => ({
      topic,
      difficulty,
      available: questions.filter(
        (q) => q.topic === topic && q.difficulty === difficulty,
      ).length,
    })),
  );
}

async function buildCourse(plan: CoursePlan, ai: AiClient, report: string[]) {
  console.log(`\n# ${plan.title}`);
  const raw = plan.load();
  const rawPerExam = new Map<string, number>();
  for (const r of raw)
    if (r.exam) rawPerExam.set(r.exam, (rawPerExam.get(r.exam) ?? 0) + 1);

  // 1. Làm sạch, bỏ trùng (so nội dung + phương án đã chuẩn hóa)
  const dropped: Record<string, number> = {};
  const seen = new Set<string>();
  const clean: CleanQuestion[] = [];
  for (const r of raw) {
    const c = cleanQuestion(r);
    if (!c.ok) {
      dropped[c.reason] = (dropped[c.reason] ?? 0) + 1;
      continue;
    }
    const key = normalizeContent(
      `${c.value.content}|${c.value.options
        .map((o) => o.content)
        .sort()
        .join('|')}`,
    );
    if (seen.has(key)) {
      dropped['Trùng'] = (dropped['Trùng'] ?? 0) + 1;
      continue;
    }
    seen.add(key);
    clean.push(c.value);
  }

  // 2. AI phân loại chương và độ khó
  const chapterTitles = plan.chapters.map((c) => c.title);
  const { map: cls, degenerate } = await classifyCourse(
    ai,
    plan.slug,
    chapterTitles,
    clean,
  );

  // 3. Bài đọc Wikipedia (một bài mỗi chương) + video người dùng tự điền
  const videos = existsSync(VIDEOS)
    ? ((JSON.parse(readFileSync(VIDEOS, 'utf8')) as { videos?: VideoEntry[] })
        .videos ?? [])
    : [];
  const chapters: DatasetCourse['chapters'] = [];
  const lessonOf = new Map<number, string>();
  for (const [i, ch] of plan.chapters.entries()) {
    const lessons: DatasetLesson[] = [];
    const wiki = await wikiLesson(ch.wiki);
    if (wiki) {
      lessons.push({
        type: 'READING',
        title: wiki.title,
        content: wiki.content,
      });
      lessonOf.set(i + 1, wiki.title);
    } else {
      report.push(
        `- Chương "${ch.title}": không có bài Wikipedia phù hợp, bỏ bài đọc`,
      );
    }
    for (const v of videos.filter(
      (x) => x.course === plan.slug && x.chapter === ch.title,
    )) {
      lessons.push({
        type: 'VIDEO',
        title: v.title,
        content: '',
        videoUrl: v.url,
        durationSec: v.durationSec ?? 0,
      });
    }
    chapters.push({ title: ch.title, lessons });
  }

  // 4. Đề thật đủ câu thì giữ thành chủ đề riêng để làm kỳ thi
  const keptPerExam = new Map<string, number>();
  for (const q of clean)
    if (q.exam) keptPerExam.set(q.exam, (keptPerExam.get(q.exam) ?? 0) + 1);
  const realExams = [...keptPerExam]
    .filter(
      ([exam, n]) => n >= EXAM_MIN_RATIO * (rawPerExam.get(exam) ?? Infinity),
    )
    .map(([exam]) => exam)
    .sort();

  const questions: DatasetQuestion[] = clean.map((q) => {
    const c = cls.get(q.ref)!;
    const chapterTopic = c.chapter
      ? chapterTitles[c.chapter - 1]
      : GENERAL_TOPIC;
    return {
      ref: q.ref,
      topic: q.exam && realExams.includes(q.exam) ? q.exam : chapterTopic,
      lesson: c.chapter ? (lessonOf.get(c.chapter) ?? null) : null,
      difficulty: c.difficulty,
      content: q.content,
      options: q.options,
      explanation: q.explanation,
      source: q.source,
    };
  });
  const practiceTopics = [...chapterTitles, GENERAL_TOPIC];
  // Mỗi chương luôn là một chủ đề cùng tên (kể cả khi chưa có câu); "Tổng hợp" chỉ khi có câu
  const topics = [
    ...chapterTitles,
    ...(questions.some((q) => q.topic === GENERAL_TOPIC)
      ? [GENERAL_TOPIC]
      : []),
    ...realExams,
  ];

  // 5. Đề ôn: mỗi ô ≤ 50% số câu của ô, chỉ trên chủ đề ôn (không lấy câu của đề thật)
  const cells = cellsOf(questions, practiceTopics);
  const blueprints = [
    {
      title: `Ôn nhanh: ${plan.title}`,
      durationSec: 20 * 60,
      rules: allocate(cells, 15),
    },
    {
      title: `Thi thử: ${plan.title}`,
      durationSec: 60 * 60,
      rules: allocate(cells, 40),
    },
  ];
  const mockRules = blueprints[1].rules;
  const subject = plan.title.split(' (')[0];
  const exams: DatasetExam[] = [
    {
      title: `Kỳ thi chính thức: ${plan.title}`,
      durationSec: 60 * 60,
      kind: 'OPEN',
      rules: mockRules,
    },
    {
      title: `Kỳ thi đã kết thúc (mẫu): ${plan.title}`,
      durationSec: 60 * 60,
      kind: 'CLOSED',
      rules: mockRules,
    },
    ...realExams.map((exam) => {
      const kept = keptPerExam.get(exam)!;
      const total = rawPerExam.get(exam)!;
      return {
        // Chủ đề giữ tên đề gốc (luật trỏ tới chủ đề đó); tên kỳ thi thêm môn và số câu còn giữ
        title: `${subject} – ${exam}${kept < total ? ` (${kept}/${total} câu)` : ''}`,
        durationSec: (plan.slug === 'tieng-anh-thpt' ? 60 : 50) * 60,
        kind: 'OPEN' as const,
        // Lấy hết câu còn giữ của đề (mọi độ khó)
        rules: cellsOf(questions, [exam])
          .filter((c) => c.available > 0)
          .map((c) => ({
            topic: c.topic,
            difficulty: c.difficulty,
            count: c.available,
          })),
      };
    }),
  ];

  const course: DatasetCourse = {
    slug: plan.slug,
    title: plan.title,
    description: plan.description,
    chapters,
    topics,
    questions,
    blueprints,
    exams,
  };
  writeFileSync(
    join(OUT, `${plan.slug}.json`),
    JSON.stringify(course, null, 1),
  );

  // Báo cáo
  const byAi = [...cls.values()].filter((c) => c.byAi).length;
  const general = questions.filter((q) => q.topic === GENERAL_TOPIC).length;
  const withLesson = questions.filter((q) => q.lesson).length;
  report.push(
    `\n## ${plan.title} (\`${plan.slug}\`)`,
    `- Câu thô ${raw.length}, giữ **${questions.length}**, bỏ: ${
      Object.entries(dropped)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ') || 'không'
    }`,
    `- AI phân loại: ${byAi}/${clean.length} câu có kết quả (${degenerate} lô bị loại vì lặp mẫu); ${clean.length - general - questions.filter((q) => realExams.includes(q.topic)).length} câu vào chương, ${general} câu vào "${GENERAL_TOPIC}"; ${withLesson} câu gắn bài học`,
    `- Bài học: ${chapters.reduce((n, c) => n + c.lessons.length, 0)} (${chapters.length} chương); đề ôn: ${blueprints.map((b) => `${b.title} ${b.rules.reduce((n, r) => n + r.count, 0)} câu`).join(', ')}`,
    `- Kỳ thi: ${exams.length} (${realExams.length} đề thật: ${realExams.join('; ') || 'không'})`,
    '',
    '| Chủ đề | Dễ | Trung bình | Khó |',
    '|---|---:|---:|---:|',
    ...topics.map(
      (t) =>
        `| ${t} | ${DIFFICULTIES.map((d) => questions.filter((q) => q.topic === t && q.difficulty === d).length).join(' | ')} |`,
    ),
  );
  console.log(report.slice(-topics.length - 8).join('\n'));
}

async function main() {
  const only = process.argv[2];
  const plans = only ? COURSES.filter((c) => c.slug === only) : COURSES;
  if (plans.length === 0) throw new Error(`Không có khóa "${only}"`);
  mkdirSync(OUT, { recursive: true });
  const ai = client();
  const report: string[] = [];
  for (const plan of plans) await buildCourse(plan, ai, report);
  writeFileSync(
    join(OUT, 'index.json'),
    // Chỉ các khóa đã có file (build một khóa thì khóa khác có thể chưa dựng)
    JSON.stringify(
      {
        path: PATH,
        courses: COURSES.map((c) => c.slug).filter((s) =>
          existsSync(join(OUT, `${s}.json`)),
        ),
      },
      null,
      1,
    ),
  );
  const reportFile = join(OUT, only ? `BAO-CAO-${only}.md` : 'BAO-CAO.md');
  writeFileSync(
    reportFile,
    `# Báo cáo build bộ dữ liệu (${new Date().toISOString().slice(0, 10)}, AI: ${ai.fastModel})\n${report.join('\n')}\n`,
  );
  console.log(`\nĐã ghi ${OUT}`);
}

if (require.main === module) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
