import {
  Controller,
  Get,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { PaymentsService } from './payments.service';

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Roles(Role.STUDENT, Role.INSTRUCTOR)
  @Post('courses/:id/checkout')
  checkout(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) courseId: string,
    @Ip() ip: string,
  ) {
    return this.payments.checkout(user, courseId, ip);
  }

  /** VNPay gọi vào (server-to-server): không cần đăng nhập, xác thực bằng chữ ký */
  @Public()
  @SkipThrottle()
  @Get('payments/vnpay/ipn')
  ipn(@Query() query: Record<string, unknown>) {
    return this.payments.ipn(query);
  }
}
