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

/** Thứ tự phương án của mỗi câu cho một lần làm: xáo trộn, riêng câu đúng/sai giữ "Đúng" rồi "Sai". */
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
      question: { select: { type: true } },
    },
  });
  const byQuestion = new Map<string, string[]>();
  const trueFalse = new Set<string>();
  for (const o of options) {
    byQuestion.set(o.questionId, [
      ...(byQuestion.get(o.questionId) ?? []),
      o.id,
    ]);
    if (o.question.type === QuestionType.TRUE_FALSE)
      trueFalse.add(o.questionId);
  }
  return new Map(
    questionIds.map((id) => [
      id,
      trueFalse.has(id)
        ? (byQuestion.get(id) ?? [])
        : shuffle(byQuestion.get(id) ?? []),
    ]),
  );
}
