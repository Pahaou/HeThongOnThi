import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { CourseLevel } from '../../generated/prisma/client';

export class CreateCourseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  thumbnailUrl?: string;

  @IsOptional()
  @IsEnum(CourseLevel)
  level?: CourseLevel;

  /** Tạo khóa từ bản nháp: tên, mô tả, chương và bài lấy từ nháp trên server. */
  @IsOptional()
  @IsUUID()
  draftId?: string;
}

/** Lý do bắt buộc khi admin khóa, từ chối duyệt hoặc từ chối xóa. */
export class ReasonDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;
}

export class ApproveCourseDto {
  /** Bản admin đã xem: giảng viên rút lại sửa rồi gửi lại thì duyệt bị chặn. */
  @IsISO8601()
  updatedAt!: string;
}

export class UpdateCourseDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  thumbnailUrl?: string | null;

  /** null = khóa khác, không thuộc cấp học nào */
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsEnum(CourseLevel)
  level?: CourseLevel | null;

  @IsOptional()
  @IsBoolean()
  published?: boolean;

  /** VND: 0 là miễn phí, có phí thì 2.000–10.000.000 (giới hạn đặt ra cho khóa học) */
  @ValidateIf((_, v) => v !== undefined && v !== 0)
  @IsInt()
  @Min(2_000)
  @Max(10_000_000)
  price?: number;
}

export class ListCoursesQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }: { value: string }) => value?.trim())
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize: number = 12;
}
