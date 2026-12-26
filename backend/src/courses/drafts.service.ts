import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertEditable, canManageCourse } from './course-access';
import { SaveDraftDto } from './dto/draft.dto';

const MAX_DRAFTS = 50;

@Injectable()
export class DraftsService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.courseDraft.findMany({
      where: { instructorId: userId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async get(userId: string, id: string) {
    const draft = await this.prisma.courseDraft.findFirst({
      where: { id, instructorId: userId },
    });
    if (!draft) throw new NotFoundException('Không tìm thấy bản nháp');
    return draft;
  }

  async save(actor: JwtPayload, id: string, dto: SaveDraftDto) {
    const content = dto.content as unknown as Prisma.InputJsonObject;
    const { count } = await this.prisma.courseDraft.updateMany({
      where: {
        id,
        instructorId: actor.sub,
        // Cùng tab thì luôn nhận, kể cả khi lần lưu trước mất phản hồi nên tab còn giữ version cũ
        OR: [{ editorId: dto.editorId }, { version: dto.version }],
      },
      data: { content, editorId: dto.editorId, version: { increment: 1 } },
    });
    if (count === 0) await this.create(actor, id, dto, content);
    return this.prisma.courseDraft.findUniqueOrThrow({
      where: { id },
      select: { id: true, version: true, updatedAt: true },
    });
  }

  private async create(
    actor: JwtPayload,
    id: string,
    dto: SaveDraftDto,
    content: Prisma.InputJsonObject,
  ) {
    const conflict = () =>
      new ConflictException({
        code: 'DRAFT_CONFLICT',
        message: 'Bản nháp này đã được sửa hoặc xóa ở nơi khác',
      });
    if (dto.version > 0) throw conflict();
    if (!dto.courseId !== !dto.lessonKey) {
      throw new BadRequestException('Nháp bài học cần đủ khóa và bài');
    }
    if (dto.courseId) {
      const course = await this.prisma.course.findUnique({
        where: { id: dto.courseId },
      });
      if (!course) throw new NotFoundException('Không tìm thấy khóa học');
      if (!canManageCourse(course, actor)) throw new ForbiddenException();
      assertEditable(course);
    } else if (await this.prisma.course.count({ where: { id } })) {
      // Khóa đã tạo xong từ nháp này: lần tự lưu đến muộn không được dựng lại nháp
      throw conflict();
    }
    const total = await this.prisma.courseDraft.count({
      where: { instructorId: actor.sub },
    });
    if (total >= MAX_DRAFTS) {
      throw new BadRequestException(
        `Mỗi giảng viên giữ tối đa ${MAX_DRAFTS} bản nháp, hãy xóa bớt nháp cũ`,
      );
    }
    try {
      await this.prisma.courseDraft.create({
        data: {
          id,
          instructorId: actor.sub,
          courseId: dto.courseId,
          lessonKey: dto.lessonKey,
          editorId: dto.editorId,
          content,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw conflict();
      }
      throw e;
    }
  }

  async remove(userId: string, id: string) {
    await this.prisma.courseDraft.deleteMany({
      where: { id, instructorId: userId },
    });
  }
}
