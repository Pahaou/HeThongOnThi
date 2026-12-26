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
import { ChapterDto, ChapterQuestionsDto, ReorderDto } from './dto/chapter.dto';
import {
  ApproveCourseDto,
  CreateCourseDto,
  ReasonDto,
  UpdateCourseDto,
} from './dto/course.dto';
import { SaveDraftDto } from './dto/draft.dto';
import { CreateLessonDto, UpdateLessonDto } from './dto/lesson.dto';
import { DraftsService } from './drafts.service';
import { ManageService } from './manage.service';
import { ReviewService } from './review.service';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

/** API cho giảng viên soạn khóa học. Admin chỉ xem, duyệt đăng, ẩn/hiện, khóa/mở khóa và duyệt xóa. */
@Roles(Role.INSTRUCTOR)
@Controller('manage')
export class ManageController {
  constructor(
    private readonly manage: ManageService,
    private readonly drafts: DraftsService,
    private readonly review: ReviewService,
  ) {}

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Get('courses')
  listCourses(@CurrentUser() actor: JwtPayload) {
    return this.manage.listCourses(actor);
  }

  @Post('courses')
  createCourse(@CurrentUser() actor: JwtPayload, @Body() dto: CreateCourseDto) {
    return this.manage.createCourse(actor, dto);
  }

  @Roles(Role.ADMIN)
  @Put('courses/:id/lock')
  lockCourse(@Id() id: string, @Body() dto: ReasonDto) {
    return this.manage.lockCourse(id, dto.reason);
  }

  @Roles(Role.ADMIN)
  @Delete('courses/:id/lock')
  unlockCourse(@Id() id: string) {
    return this.manage.unlockCourse(id);
  }

  @Get('course-drafts')
  listDrafts(@CurrentUser() actor: JwtPayload) {
    return this.drafts.list(actor.sub);
  }

  @Get('course-drafts/:id')
  getDraft(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.drafts.get(actor.sub, id);
  }

  @Put('course-drafts/:id')
  saveDraft(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: SaveDraftDto,
  ) {
    return this.drafts.save(actor, id, dto);
  }

  @Delete('course-drafts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteDraft(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.drafts.remove(actor.sub, id);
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

  /** Duyệt yêu cầu xóa mà giảng viên đã gửi. */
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

  @Delete('courses/:id/delete-request')
  @HttpCode(HttpStatus.NO_CONTENT)
  clearDeleteRequest(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.manage.clearDeleteRequest(actor, id);
  }

  @Roles(Role.ADMIN)
  @Post('courses/:id/delete-request/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  rejectDelete(@Id() id: string, @Body() dto: ReasonDto) {
    return this.manage.rejectDelete(id, dto.reason);
  }

  // ---------- Duyệt đăng (ADR-010) ----------

  @Post('courses/:id/submit')
  @HttpCode(HttpStatus.NO_CONTENT)
  submit(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.review.submit(actor, id);
  }

  @Delete('courses/:id/submit')
  @HttpCode(HttpStatus.NO_CONTENT)
  withdraw(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.review.withdraw(actor, id);
  }

  @Post('courses/:id/revision')
  openRevision(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.review.openRevision(actor, id);
  }

  /** :id là id của bản sửa. */
  @Delete('revisions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  discardRevision(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.review.discardRevision(actor, id);
  }

  @Roles(Role.ADMIN)
  @Get('revisions/:id/changes')
  changes(@Id() id: string) {
    return this.review.changes(id);
  }

  @Roles(Role.ADMIN)
  @Post('courses/:id/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  approve(@Id() id: string, @Body() dto: ApproveCourseDto) {
    return this.review.approve(id, dto.updatedAt);
  }

  @Roles(Role.ADMIN)
  @Post('courses/:id/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  reject(@Id() id: string, @Body() dto: ReasonDto) {
    return this.review.reject(id, dto.reason);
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

  @Put('chapters/:id/questions')
  @HttpCode(HttpStatus.NO_CONTENT)
  setChapterQuestions(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: ChapterQuestionsDto,
  ) {
    return this.manage.setChapterQuestions(actor, id, dto.questionIds);
  }

  /** Admin xem câu kiểm tra kèm đáp án trước khi duyệt. */
  @Roles(Role.ADMIN)
  @Get('courses/:id/chapter-questions')
  chapterQuestions(@Id() id: string) {
    return this.manage.chapterQuestions(id);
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
