import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CourseLevel, LessonType } from '../../generated/prisma/client';

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

// Nháp được phép dở dang: chỉ giới hạn kiểu và độ dài, đủ hay thiếu kiểm khi tạo khóa
export class DraftLessonDto {
  @IsEnum(LessonType)
  type!: LessonType;

  @IsString()
  @MaxLength(200)
  title!: string;

  @IsString()
  @MaxLength(2000)
  videoUrl!: string;

  @IsString()
  @MaxLength(100_000)
  content!: string;

  @IsString()
  @MaxLength(2000)
  importantNote!: string;

  @IsInt()
  @Min(0)
  @Max(24 * 60 * 60)
  durationSec!: number;
}

export class DraftChapterDto {
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => DraftLessonDto)
  lessons!: DraftLessonDto[];
}

/** Khóa mới dùng title/description/level/chapters; bài đang sửa của khóa đã có dùng lesson. */
export class DraftContentDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsEnum(CourseLevel)
  level?: CourseLevel | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DraftChapterDto)
  chapters?: DraftChapterDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DraftLessonDto)
  lesson?: DraftLessonDto;
}

export class SaveDraftDto {
  /** Version đọc gần nhất; 0 khi nháp chưa có trên server. */
  @IsInt()
  @Min(0)
  version!: number;

  /** Mỗi lần mở trang soạn là một id mới. */
  @IsUUID()
  editorId!: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @Matches(new RegExp(`^(?:new:)?${UUID}$`, 'i'))
  lessonKey?: string;

  @ValidateNested()
  @Type(() => DraftContentDto)
  content!: DraftContentDto;
}
