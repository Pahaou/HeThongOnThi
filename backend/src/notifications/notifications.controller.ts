import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  NotificationSettingsDto,
  PushEndpointDto,
  PushSubscriptionDto,
  ReadDto,
} from './notifications.dto';
import { NotificationsService } from './notifications.service';
import { PushSender } from './push';

@Roles(Role.STUDENT, Role.INSTRUCTOR)
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly prisma: PrismaService,
    private readonly push: PushSender,
  ) {}

  @Get()
  list(@CurrentUser() user: JwtPayload) {
    return this.notifications.list(user.sub);
  }

  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(@CurrentUser() user: JwtPayload, @Body() dto?: ReadDto) {
    return this.notifications.markRead(user.sub, dto?.id);
  }

  @Get('settings')
  async settings(@CurrentUser() user: JwtPayload) {
    const { mutedNotifications: muted } =
      await this.prisma.user.findUniqueOrThrow({
        where: { id: user.sub },
        select: { mutedNotifications: true },
      });
    return { muted, pushKey: this.push.publicKey };
  }

  @Put('settings')
  @HttpCode(HttpStatus.NO_CONTENT)
  async updateSettings(
    @CurrentUser() user: JwtPayload,
    @Body() dto: NotificationSettingsDto,
  ) {
    await this.prisma.user.update({
      where: { id: user.sub },
      data: { mutedNotifications: dto.muted },
    });
  }

  /** Bật trên thiết bị này. Máy dùng chung: người bật sau thay người trước. */
  @Post('push')
  @HttpCode(HttpStatus.NO_CONTENT)
  async subscribe(
    @CurrentUser() user: JwtPayload,
    @Body() { endpoint, keys }: PushSubscriptionDto,
  ) {
    const data = { userId: user.sub, p256dh: keys.p256dh, auth: keys.auth };
    await this.prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, ...data },
      update: data,
    });
  }

  @Delete('push')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unsubscribe(
    @CurrentUser() user: JwtPayload,
    @Body() { endpoint }: PushEndpointDto,
  ) {
    await this.prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: user.sub },
    });
  }
}
