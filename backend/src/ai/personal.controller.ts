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
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreatePersonalSetDto, ReportQuestionDto } from './dto/ai.dto';
import { AiExamLock } from './exam-lock.guard';
import { PersonalService } from './personal.service';

const Id = () => Param('id', ParseUUIDPipe);

/** Bộ câu cá nhân của học viên (FR-28); khóa trong giờ thi như mọi route AI. */
@Throttle({ default: { limit: 10, ttl: 60_000 } })
@AiExamLock()
@Controller('ai')
export class PersonalController {
  constructor(private readonly personal: PersonalService) {}

  @Post('personal-sets')
  create(@CurrentUser() user: JwtPayload, @Body() dto: CreatePersonalSetDto) {
    return this.personal.create(user, dto);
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

  @Post('personal-questions/:id/propose')
  propose(@CurrentUser() user: JwtPayload, @Id() id: string) {
    return this.personal.propose(user, id);
  }
}
