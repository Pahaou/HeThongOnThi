import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { MAX_SITE_IMAGE_BYTES } from '../site/site.service';
import {
  BroadcastDto,
  ConversationStatusDto,
  ListConversationsQuery,
  MessageDto,
  NewConversationDto,
} from './inbox.dto';
import { InboxService } from './inbox.service';

const OneImage = () =>
  UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_SITE_IMAGE_BYTES, files: 1 },
    }),
  );
const SEND_LIMIT = { default: { limit: 20, ttl: 60_000 } };

// Mọi route đều lọc theo người trong token: ngoài admin, ai cũng chỉ thấy cuộc trò chuyện của mình
@Roles(Role.STUDENT, Role.INSTRUCTOR, Role.ADMIN)
@Controller()
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  @Get('inbox')
  list(
    @CurrentUser() user: JwtPayload,
    @Query() query: ListConversationsQuery,
  ) {
    return this.inbox.list(user, query);
  }

  @Get('inbox/unread')
  unread(@CurrentUser() user: JwtPayload) {
    return this.inbox.unread(user);
  }

  @Roles(Role.STUDENT, Role.INSTRUCTOR)
  @Throttle(SEND_LIMIT)
  @Post('inbox')
  @OneImage()
  create(
    @CurrentUser() user: JwtPayload,
    @Body() dto: NewConversationDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.inbox.create(user, dto, file);
  }

  @Get('inbox/:id')
  open(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inbox.open(user, id);
  }

  @Throttle(SEND_LIMIT)
  @Post('inbox/:id/messages')
  @HttpCode(HttpStatus.NO_CONTENT)
  @OneImage()
  reply(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MessageDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.inbox.reply(user, id, dto.body, file);
  }

  @Roles(Role.ADMIN)
  @Patch('inbox/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConversationStatusDto,
  ) {
    return this.inbox.setStatus(id, dto.status);
  }

  @Roles(Role.ADMIN)
  @Post('incidents/:id/reply')
  @HttpCode(HttpStatus.OK)
  broadcast(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BroadcastDto,
  ) {
    return this.inbox.broadcast(user, id, dto.body);
  }

  @Get('inbox/messages/:id/image')
  async image(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const path = await this.inbox.imagePath(user, id);
    await access(path).catch(() => {
      throw new NotFoundException('Không tìm thấy ảnh');
    });
    return new StreamableFile(createReadStream(path));
  }
}
