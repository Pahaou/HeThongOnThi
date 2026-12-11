import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { ChapterDto, ReorderDto } from './dto/chapter.dto';
import {
  CreateCourseDto,
  CreateCourseRequestDto,
  RejectCourseRequestDto,
  UpdateCourseDto,
} from './dto/course.dto';
import { CreateLessonDto, UpdateLessonDto } from './dto/lesson.dto';
import { ManageService } from './manage.service';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** API cho giảng viên soạn khóa học. Admin xem danh sách, ẩn/hiện, xóa, tạo khóa cho giảng viên và duyệt yêu cầu tạo khóa. */
@Roles(Role.INSTRUCTOR)
@Controller('manage')
export class ManageController {
  constructor(private readonly manage: ManageService) {}

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Get('courses')
  listCourses(@CurrentUser() actor: JwtPayload) {
    return this.manage.listCourses(actor);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Post('courses')
  createCourse(@CurrentUser() actor: JwtPayload, @Body() dto: CreateCourseDto) {
    return this.manage.createCourse(actor, dto);
  }

  @Post('course-requests')
  createRequest(
    @CurrentUser() actor: JwtPayload,
    @Body() dto: CreateCourseRequestDto,
  ) {
    return this.manage.createRequest(actor, dto);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Get('course-requests')
  listRequests(@CurrentUser() actor: JwtPayload) {
    return this.manage.listRequests(actor);
  }

  @Roles(Role.ADMIN)
  @Post('course-requests/:id/approve')
  approveRequest(@Id() id: string) {
    return this.manage.approveRequest(id);
  }

  @Roles(Role.ADMIN)
  @Post('course-requests/:id/reject')
  rejectRequest(@Id() id: string, @Body() dto: RejectCourseRequestDto) {
    return this.manage.rejectRequest(id, dto);
  }

  @Get('courses/:id')
  getCourse(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.getCourse(actor, id);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Patch('courses/:id')
  updateCourse(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: UpdateCourseDto,
  ) {
    return this.manage.updateCourse(actor, id, dto);
  }

  /** Chỉ admin xóa thật; giảng viên gửi yêu cầu xóa khóa của mình. */
  @Roles(Role.ADMIN)
  @Delete('courses/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteCourse(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.deleteCourse(actor, id);
  }

  @Post('courses/:id/delete-request')
  @HttpCode(HttpStatus.NO_CONTENT)
  requestDelete(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.requestDelete(actor, id);
  }

  /** Giảng viên rút lại, hoặc admin từ chối. */
  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Delete('courses/:id/delete-request')
  @HttpCode(HttpStatus.NO_CONTENT)
  clearDeleteRequest(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.clearDeleteRequest(actor, id);
  }

  @Post('courses/:id/chapters')
  addChapter(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: ChapterDto,
  ) {
    return this.manage.addChapter(actor, id, dto);
  }

  @Put('courses/:id/chapter-order')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorderChapters(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: ReorderDto,
  ) {
    return this.manage.reorderChapters(actor, id, dto.ids);
  }

  @Patch('chapters/:id')
  updateChapter(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: ChapterDto,
  ) {
    return this.manage.updateChapter(actor, id, dto);
  }

  @Delete('chapters/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteChapter(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.deleteChapter(actor, id);
  }

  @Post('chapters/:id/lessons')
  addLesson(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: CreateLessonDto,
  ) {
    return this.manage.addLesson(actor, id, dto);
  }

  @Put('chapters/:id/lesson-order')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorderLessons(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: ReorderDto,
  ) {
    return this.manage.reorderLessons(actor, id, dto.ids);
  }

  @Patch('lessons/:id')
  updateLesson(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: UpdateLessonDto,
  ) {
    return this.manage.updateLesson(actor, id, dto);
  }

  @Delete('lessons/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteLesson(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.deleteLesson(actor, id);
  }

  @Post('lessons/:id/attachments')
  @UseInterceptors(FileInterceptor('file'))
  addAttachment(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    return this.manage.addAttachment(actor, id, file);
  }

  @Delete('attachments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteAttachment(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.deleteAttachment(actor, id);
  }
}
