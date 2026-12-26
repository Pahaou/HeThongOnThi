import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { IncidentFeature, Role } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MAX_SITE_IMAGE_BYTES } from '../site/site.service';
import { IncidentStatusDto, MaintenanceDto, ReportDto } from './incidents.dto';
import { IncidentsService } from './incidents.service';
import { MaintenanceService } from './maintenance.service';

@Roles(Role.ADMIN)
@Controller()
export class IncidentsController {
  constructor(
    private readonly incidents: IncidentsService,
    private readonly maintenance: MaintenanceService,
    private readonly prisma: PrismaService,
  ) {}

  @Roles(Role.INSTRUCTOR)
  @Post('incidents/reports')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_SITE_IMAGE_BYTES, files: 1 },
    }),
  )
  report(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ReportDto,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.incidents.report(user.sub, dto, file);
  }

  @Get('incidents')
  list() {
    return this.incidents.list();
  }

  @Patch('incidents/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IncidentStatusDto,
  ) {
    return this.incidents.setStatus(id, dto.status);
  }

  @Get('incidents/reports/:id/image')
  async image(@Param('id', ParseUUIDPipe) id: string) {
    const path = await this.incidents.imagePath(id);
    await access(path).catch(() => {
      throw new NotFoundException('Không tìm thấy ảnh');
    });
    return new StreamableFile(createReadStream(path));
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Get('maintenance/course-create')
  async status() {
    return {
      maintenance: await this.maintenance.find(IncidentFeature.COURSE_CREATE),
    };
  }

  @Put('maintenance/course-create')
  start(@Body() dto: MaintenanceDto) {
    return this.maintenance.start(IncidentFeature.COURSE_CREATE, dto);
  }

  @Delete('maintenance/course-create')
  @HttpCode(HttpStatus.NO_CONTENT)
  stop() {
    return this.maintenance.stop(IncidentFeature.COURSE_CREATE);
  }

  @Roles(Role.STUDENT, Role.INSTRUCTOR, Role.ADMIN)
  @Get('notifications')
  notifications(@CurrentUser() user: JwtPayload) {
    return this.prisma.notification.findMany({
      where: { userId: user.sub },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Roles(Role.STUDENT, Role.INSTRUCTOR, Role.ADMIN)
  @Post('notifications/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markRead(@CurrentUser() user: JwtPayload) {
    await this.prisma.notification.updateMany({
      where: { userId: user.sub, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
