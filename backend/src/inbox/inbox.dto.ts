import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ConversationKind,
  ConversationStatus,
  Role,
} from '../generated/prisma/client';

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

export class MessageDto {
  /** Được để trống khi có ảnh. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  body?: string;
}

export class NewConversationDto extends MessageDto {
  // Duyệt đăng, duyệt xóa do hệ thống mở khi giảng viên gửi yêu cầu
  @IsIn([ConversationKind.BUG, ConversationKind.OTHER])
  kind!: ConversationKind;

  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject!: string;
}

export class BroadcastDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body!: string;
}

export class ConversationStatusDto {
  @IsEnum(ConversationStatus)
  status!: ConversationStatus;
}

export class ListConversationsQuery {
  @IsOptional()
  @IsEnum(ConversationKind)
  kind?: ConversationKind;

  @IsOptional()
  @IsEnum(ConversationStatus)
  status?: ConversationStatus;

  @IsOptional()
  @IsIn([Role.STUDENT, Role.INSTRUCTOR])
  role?: Role;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  q?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
}
