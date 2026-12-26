import { QuestionStatus, QuestionType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { shuffle } from './grading';

/** Khóa nhóm câu hỏi theo chủ đề + độ khó, dùng chung cho đếm và sinh đề. */
export const poolKey = (topicId: string, difficulty: string) =>
  `${topicId}:${difficulty}`;

/** Id các câu ACTIVE của khóa, nhóm theo chủ đề + độ khó. */
export async function loadPools(
  prisma: PrismaService,
  courseId: string,
  topicIds?: string[],
): Promise<Map<string, string[]>> {
  const rows = await prisma.question.findMany({
    where: {
      courseId,
      status: QuestionStatus.ACTIVE,
      topicId: topicIds ? { in: topicIds } : undefined,
    },
    select: { id: true, topicId: true, difficulty: true },
  });
  const pools = new Map<string, string[]>();
  for (const q of rows) {
    const key = poolKey(q.topicId, q.difficulty);
    const list = pools.get(key) ?? [];
    list.push(q.id);
    pools.set(key, list);
  }
  return pools;
}

const REFERS_TO_OTHERS = [
  // "Tất cả các phương án trên", "Không có đáp án nào ở trên"
  /^(cả|tất cả|không|các|mọi)\s.*\strên\.?$/i,
  // "Tất cả đều sai", "Không có phương án nào đúng"
  /^(cả|tất cả|không)\s.*(đều|nào)\s+(đúng|sai)\.?$/i,
  // "Cả A và B đúng", "a, b và c", "Đáp án A hoặc C"
  /^((cả|chỉ|câu|ý|đáp án|phương án)\s+)*\(?[a-d]\)?(\s*(,|;|&|và|hoặc)\s*\(?[a-d]\)?)+(\s+(đều\s+)?(đúng|sai))?\.?$/i,
];

/** Phương án nhắc tới phương án khác theo vị trí: đảo thứ tự là sai nghĩa. */
export const refersToOtherOptions = (content: string) =>
  REFERS_TO_OTHERS.some((r) => r.test(content.trim().normalize('NFC')));

/** Thứ tự phương án của mỗi câu cho một lần làm: xáo trộn, trừ câu đúng/sai và câu có "Cả A và B đúng". */
export async function optionOrders(
  prisma: PrismaService,
  questionIds: string[],
): Promise<Map<string, string[]>> {
  const options = await prisma.questionOption.findMany({
    where: { questionId: { in: questionIds } },
    orderBy: { position: 'asc' },
    select: {
      id: true,
      questionId: true,
      content: true,
      question: { select: { type: true } },
    },
  });
  const byQuestion = new Map<string, string[]>();
  const fixed = new Set<string>();
  for (const o of options) {
    byQuestion.set(o.questionId, [
      ...(byQuestion.get(o.questionId) ?? []),
      o.id,
    ]);
    if (
      o.question.type === QuestionType.TRUE_FALSE ||
      refersToOtherOptions(o.content)
    )
      fixed.add(o.questionId);
  }
  return new Map(
    questionIds.map((id) => [
      id,
      fixed.has(id)
        ? (byQuestion.get(id) ?? [])
        : shuffle(byQuestion.get(id) ?? []),
    ]),
  );
}
