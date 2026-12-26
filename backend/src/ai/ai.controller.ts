import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { extname } from 'node:path';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { respondSse } from '../common/sse';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { AiService } from './ai.service';
import {
  ChatDto,
  DraftLessonDto,
  GenerateQuestionsDto,
  FillGapDto,
  ReviewQuestionsDto,
  SuggestBlueprintDto,
} from './dto/ai.dto';
import { ChatService } from './chat.service';
import { AiExamLock } from './exam-lock.guard';
import { ExamSummaryService } from './exam-summary.service';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);
// Chặn gọi dồn dập ngoài giới hạn lượt/ngày
const AI_THROTTLE = { default: { limit: 10, ttl: 60_000 } };
const SOURCE_EXTENSIONS = new Set(['.pdf', '.txt', '.md']);
// Tài liệu nguồn cho AI: 1 file PDF/txt/md, tối đa 10MB, giữ trong bộ nhớ
const SOURCE_UPLOAD = FileInterceptor('file', {
  storage: memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (SOURCE_EXTENSIONS.has(extname(file.originalname).toLowerCase()))
      cb(null, true);
    else
      cb(new BadRequestException('Chỉ nhận file .pdf, .txt hoặc .md'), false);
  },
});

// Admin chỉ quản trị, không dùng AI; từng route bên dưới có thể thu hẹp thêm
@Roles(Role.STUDENT, Role.INSTRUCTOR)
@Throttle(AI_THROTTLE)
@AiExamLock()
@Controller()
export class AiController {
  constructor(
    private readonly ai: AiService,
    private readonly summaries: ExamSummaryService,
    private readonly chats: ChatService,
  ) {}

  @Get('ai/status')
  status() {
    return this.ai.status();
  }

  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/generate-questions')
  @UseInterceptors(SOURCE_UPLOAD)
  generate(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: GenerateQuestionsDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.ai.generateQuestions(actor, courseId, dto, file);
  }

  /** Như trên nhưng gửi từng câu ngay khi xong (SSE: question, done, error) */
  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/generate-questions/stream')
  @UseInterceptors(SOURCE_UPLOAD)
  generateStream(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: GenerateQuestionsDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Res() res: Response,
  ) {
    return respondSse(res, (send, signal) =>
      this.ai.generateQuestions(actor, courseId, dto, file, {
        onQuestion: (question) => send('question', question),
        signal,
      }),
    );
  }

  /** Soạn nháp nội dung bài học; trả Markdown, không lưu */
  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/draft-lesson')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(SOURCE_UPLOAD)
  draftLesson(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: DraftLessonDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.ai.draftLesson(actor, courseId, dto, file);
  }

  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/review-questions')
  @HttpCode(HttpStatus.OK)
  review(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: ReviewQuestionsDto,
  ) {
    return this.ai.reviewQuestions(actor, courseId, dto);
  }

  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/fill-explanations')
  @HttpCode(HttpStatus.OK)
  fillExplanations(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: ReviewQuestionsDto,
  ) {
    return this.ai.fillExplanations(actor, courseId, dto);
  }

  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/suggest-blueprint')
  @HttpCode(HttpStatus.OK)
  suggestBlueprint(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: SuggestBlueprintDto,
  ) {
    return this.ai.suggestBlueprint(actor, courseId, dto);
  }

  @Roles(Role.INSTRUCTOR)
  @Post('manage/courses/:courseId/ai/fill-gap')
  fillGap(
    @CurrentUser() actor: JwtPayload,
    @Id('courseId') courseId: string,
    @Body() dto: FillGapDto,
  ) {
    return this.ai.fillGap(actor, courseId, dto);
  }

  /** Tóm tắt kết quả lớp sau kỳ thi; gọi lại thì dùng bản đã lưu */
  @Roles(Role.INSTRUCTOR)
  @Post('manage/exams/:id/ai/summary')
  @HttpCode(HttpStatus.OK)
  examSummary(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.summaries.summarize(actor, id);
  }

  @Post('ai/questions/:id/explain')
  @HttpCode(HttpStatus.OK)
  explain(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.ai.explain(user, id);
  }

  @Get('courses/:courseId/ai/recommendation')
  recommendation(
    @CurrentUser() user: JwtPayload,
    @Id('courseId') courseId: string,
  ) {
    return this.ai.recommendation(user, courseId);
  }

  @Post('courses/:courseId/ai/recommended-practice')
  startRecommended(
    @CurrentUser() user: JwtPayload,
    @Id('courseId') courseId: string,
  ) {
    return this.ai.startRecommended(user, courseId);
  }

  @Get('ai/chats')
  listChats(@CurrentUser() user: JwtPayload) {
    return this.chats.list(user);
  }

  @Get('ai/chats/:id')
  getChat(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.chats.get(user, id);
  }

  @Delete('ai/chats/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeChat(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.chats.remove(user, id);
  }

  /** Trả lời dạng text/plain gửi dần (streaming) để chữ hiện ngay khi AI viết */
  @Post('ai/chat')
  async chat(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChatDto,
    @Res() res: Response,
  ) {
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const start = () => {
      if (res.headersSent) return;
      res.status(HttpStatus.OK).set({
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        // Proxy (Caddy/nginx) không gom lại mà gửi ngay từng đoạn
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
    };
    try {
      await this.chats.send(
        user,
        dto,
        // Id cuộc trò chuyện đi theo header, gửi trước chữ đầu tiên
        (id) => res.setHeader('X-Conversation-Id', id),
        (delta) => {
          start();
          res.write(delta);
        },
        abort.signal,
      );
      start();
    } catch (e) {
      // Chưa gửi chữ nào: để Nest trả lỗi JSON như mọi API khác
      if (!res.headersSent) throw e;
      const msg =
        e instanceof HttpException ? e.message : 'AI tạm thời không phản hồi';
      res.write(`\n\n⚠️ ${msg}`);
    }
    res.end();
  }
}
