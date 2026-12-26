import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { respondSse } from '../common/sse';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import {
  AiMockDto,
  CreatePersonalSetDto,
  ReportQuestionDto,
  WeaknessMockDto,
} from './dto/ai.dto';
import { MockAnalysisService } from './mock-analysis.service';
import { MockService } from './mock.service';
import { AiExamLock } from './exam-lock.guard';
import { PersonalService } from './personal.service';

const Id = () => Param('id', ParseUUIDPipe);

/** AI cho học viên: bộ câu cá nhân (FR-28), đề thi thử AI (FR-29); khóa trong giờ thi. */
@Roles(Role.STUDENT, Role.INSTRUCTOR)
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@AiExamLock()
@Controller('ai')
export class PersonalController {
  constructor(
    private readonly personal: PersonalService,
    private readonly mocks: MockService,
    private readonly analyses: MockAnalysisService,
  ) {}

  @Post('personal-sets')
  async create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreatePersonalSetDto,
  ) {
    const { duplicates, ...r } = await this.personal.create(user, dto);
    return { ...r, skipped: r.skipped + duplicates };
  }

  /** Như trên nhưng gửi từng câu ngay khi xong (SSE: question, done, error) */
  @Post('personal-sets/stream')
  createStream(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CreatePersonalSetDto,
    @Res() res: Response,
  ) {
    return respondSse(res, (send, signal) =>
      this.personal.create(user, dto, {
        onQuestion: ({ id, content, options }) =>
          send('question', {
            id,
            content,
            // Không gửi đáp án đúng để học viên còn tự ôn
            options: options.map((o) => ({ content: o.content })),
          }),
        signal,
      }),
    );
  }

  @Get('personal-sets')
  list(
    @CurrentUser() user: JwtPayload,
    @Query('courseId', ParseUUIDPipe) courseId: string,
  ) {
    return this.personal.list(user, courseId);
  }

  @Get('personal-sets/:id')
  get(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.personal.get(user, id);
  }

  @Delete('personal-sets/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.personal.remove(user, id);
  }

  @Post('personal-sets/:id/practice')
  practice(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.personal.practice(user, id);
  }

  @Post('personal-questions/:id/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  report(
    @CurrentUser() user: JwtPayload,
    @Id() id: string,
    @Body() dto: ReportQuestionDto,
  ) {
    return this.personal.report(user, id, dto);
  }

  /** Đề thi thử từ yêu cầu bằng lời: AI chỉ cấu hình, server chọn câu và chấm */
  @Post('mock')
  mock(@CurrentUser() user: JwtPayload, @Body() dto: AiMockDto) {
    return this.mocks.fromRequest(user, dto);
  }

  /** Đề theo điểm yếu dựng từ thống kê sẵn có (không gọi AI) */
  @Post('mock/weakness')
  weaknessMock(@CurrentUser() user: JwtPayload, @Body() dto: WeaknessMockDto) {
    return this.mocks.fromWeakness(user, dto);
  }

  /** Nhận xét sau thi thử và kế hoạch ôn 7 ngày (FR-30) */
  @Post('mock-analysis/:id')
  @HttpCode(HttpStatus.OK)
  analyze(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.analyses.analyze(user, id);
  }

  @Post('personal-questions/:id/propose')
  propose(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.personal.propose(user, id);
  }
}
