import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { CalendarQueryDto, StreakSettingsDto } from './streak.dto';
import { StreakService } from './streak.service';

// Mọi route chỉ dùng id trong token: không xem/sửa được chuỗi của người khác
@Roles(Role.STUDENT)
@Controller('streak')
export class StreakController {
  constructor(private readonly streaks: StreakService) {}

  @Get()
  status(@CurrentUser() user: JwtPayload) {
    return this.streaks.status(user.sub);
  }

  @Get('calendar')
  calendar(@CurrentUser() user: JwtPayload, @Query() query: CalendarQueryDto) {
    return this.streaks.calendar(user.sub, query.month);
  }

  @Put('settings')
  settings(@CurrentUser() user: JwtPayload, @Body() dto: StreakSettingsDto) {
    return this.streaks.updateSettings(user.sub, dto);
  }

  @Post('celebrated')
  @HttpCode(HttpStatus.OK)
  celebrated(@CurrentUser() user: JwtPayload) {
    return this.streaks.claimCelebration(user.sub);
  }
}
