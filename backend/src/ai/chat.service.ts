import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import {
  AiCallStatus,
  AiFeature,
  ChatRole,
  Prisma,
  Role,
} from '../generated/prisma/client';
import { assertLearner } from '../practice/learner-access';
import { PrismaService } from '../prisma/prisma.service';
import {
  AI_CLIENT,
  AI_DISABLED_MESSAGE,
  type AiClient,
  AiUnavailableError,
  type ChatTurn,
} from './ai-client';
import * as tasks from './ai-tasks';
import { AiUsageService } from './ai-usage.service';
import { ChatContextDto, ChatDto } from './dto/ai.dto';

const AUDIENCE: Record<Role, tasks.ChatAudience> = {
  STUDENT: 'học viên',
  INSTRUCTOR: 'giảng viên',
  ADMIN: 'quản trị viên',
};
// Số lượt cũ gửi lại cho AI; Ollama còn cắt tiếp cho vừa ngữ cảnh
const HISTORY_TURNS = 30;
const MAX_CONTEXT_CHARS = 6000;

/**
 * Trợ lý chat (FR-21): lưu hội thoại, gửi kèm ngữ cảnh trang đang mở. Ngữ
 * cảnh do server tự lấy từ id (không tin nội dung client gửi) sau khi kiểm
 * tra quyền; lượt ôn tập chỉ gửi những câu đã chấm.
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    private readonly usage: AiUsageService,
  ) {}

  list(user: JwtPayload) {
    return this.prisma.chatConversation.findMany({
      where: { userId: user.sub },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: { id: true, title: true, updatedAt: true },
    });
  }

  async get(user: JwtPayload, id: string) {
    const c = await this.prisma.chatConversation.findFirst({
      where: { id, userId: user.sub },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          select: { role: true, content: true, createdAt: true },
        },
      },
    });
    if (!c) throw new NotFoundException('Không tìm thấy cuộc trò chuyện');
    return c;
  }

  async remove(user: JwtPayload, id: string) {
    const { count } = await this.prisma.chatConversation.deleteMany({
      where: { id, userId: user.sub },
    });
    if (count === 0)
      throw new NotFoundException('Không tìm thấy cuộc trò chuyện');
  }

  /**
   * Gửi một câu hỏi, chữ trả lời đến dần qua onText. onStart nhận id cuộc trò
   * chuyện trước chữ đầu tiên. Lỗi trước khi có chữ thì ném HttpException.
   */
  async send(
    user: JwtPayload,
    dto: ChatDto,
    onStart: (conversationId: string) => void,
    onText: (delta: string) => void,
    signal: AbortSignal,
  ) {
    if (!this.ai.available) {
      throw new ServiceUnavailableException(AI_DISABLED_MESSAGE);
    }
    await this.usage.assertQuota(user.sub, AiFeature.CHAT);
    // Kiểm tra quyền xem ngữ cảnh trước khi ghi gì vào DB
    const context = await this.contextText(user, dto.context);

    const conversation = dto.conversationId
      ? await this.prisma.chatConversation.findFirst({
          where: { id: dto.conversationId, userId: user.sub },
        })
      : await this.prisma.chatConversation.create({
          data: { userId: user.sub, title: dto.message.trim().slice(0, 80) },
        });
    if (!conversation) {
      throw new NotFoundException('Không tìm thấy cuộc trò chuyện');
    }
    const history = (
      await this.prisma.chatMessage.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
        take: HISTORY_TURNS,
      })
    ).reverse();
    await this.prisma.chatMessage.create({
      data: {
        conversationId: conversation.id,
        role: ChatRole.USER,
        content: dto.message,
        context:
          (dto.context as Prisma.InputJsonValue | undefined) ?? undefined,
      },
    });

    const messages: ChatTurn[] = [
      ...history.map((m) => ({
        role:
          m.role === ChatRole.USER ? ('user' as const) : ('assistant' as const),
        content: m.content,
      })),
      {
        role: 'user',
        content: context ? `${context}\n\n${dto.message}` : dto.message,
      },
    ];
    while (messages[0]?.role === 'assistant') messages.shift();

    onStart(conversation.id);
    let answer = '';
    try {
      const { usage } = await this.ai.chat({
        messages,
        system: tasks.chatSystem(AUDIENCE[user.role], this.ai.webSearch),
        onText: (delta) => {
          answer += delta;
          onText(delta);
        },
        signal,
      });
      await this.usage.log(
        user.sub,
        AiFeature.CHAT,
        AiCallStatus.SUCCESS,
        usage,
      );
    } catch (e) {
      if (!signal.aborted) {
        await this.usage.log(
          user.sub,
          AiFeature.CHAT,
          AiCallStatus.FAILED,
          undefined,
          e,
        );
        if (e instanceof AiUnavailableError) {
          throw new ServiceUnavailableException(e.message);
        }
        throw e;
      }
    } finally {
      // Giữ cả phần trả lời dở khi người dùng bấm Dừng, để hội thoại khớp màn hình
      if (answer.trim()) {
        await this.prisma.chatMessage.create({
          data: {
            conversationId: conversation.id,
            role: ChatRole.ASSISTANT,
            content: answer,
          },
        });
      }
      await this.prisma.chatConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: new Date() },
      });
    }
  }

  /** Nội dung trang đang mở, bọc trong thẻ để AI coi là dữ liệu */
  private async contextText(
    user: JwtPayload,
    ctx?: ChatContextDto,
  ): Promise<string | null> {
    if (ctx?.lessonId) {
      const lesson = await this.prisma.lesson.findUnique({
        where: { id: ctx.lessonId },
        include: { chapter: { select: { courseId: true } } },
      });
      if (!lesson) throw new NotFoundException('Không tìm thấy bài học');
      await assertLearner(this.prisma, user, lesson.chapter.courseId);
      return `<bai_hoc_dang_xem tieu_de="${lesson.title}">\n${lesson.content.slice(0, MAX_CONTEXT_CHARS)}\n</bai_hoc_dang_xem>`;
    }
    if (ctx?.practiceAttemptId) {
      const attempt = await this.prisma.practiceAttempt.findUnique({
        where: { id: ctx.practiceAttemptId },
        include: {
          answers: {
            where: { isCorrect: { not: null } },
            orderBy: { position: 'asc' },
            include: {
              question: {
                select: {
                  content: true,
                  options: { orderBy: { position: 'asc' } },
                },
              },
            },
          },
        },
      });
      // Lượt ôn của người khác: 404 để không lộ là có
      if (!attempt || attempt.userId !== user.sub) {
        throw new NotFoundException('Không tìm thấy bài làm');
      }
      const lines = attempt.answers.map((a, i) => {
        const opts = a.question.options;
        const text = (ids: string[]) =>
          opts
            .filter((o) => ids.includes(o.id))
            .map((o) => o.content)
            .join('; ') || '(bỏ trống)';
        return [
          `Câu ${i + 1}: ${a.question.content}`,
          `  Đáp án đúng: ${text(opts.filter((o) => o.isCorrect).map((o) => o.id))}`,
          `  Người học chọn: ${text(a.selectedOptionIds)} → ${a.isCorrect ? 'đúng' : 'sai'}`,
        ].join('\n');
      });
      if (lines.length === 0) return null;
      return `<ket_qua_on_tap tieu_de="${attempt.title}">\n${lines.join('\n').slice(0, MAX_CONTEXT_CHARS)}\n</ket_qua_on_tap>`;
    }
    return null;
  }
}
