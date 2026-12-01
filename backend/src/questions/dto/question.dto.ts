import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  Difficulty,
  QuestionStatus,
  QuestionType,
  ReviewFlag,
} from '../../generated/prisma/client';

const BANK_STATUSES = [
  QuestionStatus.DRAFT,
  QuestionStatus.ACTIVE,
  QuestionStatus.ARCHIVED,
];
import { MAX_OPTIONS } from '../question-rules';

export class TopicDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;
}

export class OptionDto {
  /** Có id thì sửa phương án cũ, không có thì tạo mới */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  content!: string;

  @IsBoolean()
  isCorrect!: boolean;
}

export class CreateQuestionDto {
  @IsUUID()
  topicId!: string;

  @IsOptional()
  @IsUUID()
  lessonId?: string | null;

  @IsEnum(QuestionType)
  type!: QuestionType;

  @IsEnum(Difficulty)
  difficulty!: Difficulty;

  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  content!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  explanation?: string;

  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_OPTIONS)
  options!: OptionDto[];
}

export class UpdateQuestionDto {
  @IsOptional()
  @IsUUID()
  topicId?: string;

  @IsOptional()
  @IsUUID()
  lessonId?: string | null;

  @IsOptional()
  @IsEnum(QuestionType)
  type?: QuestionType;

  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  explanation?: string;

  /** Bỏ giải thích AI đề xuất (đặt explanation thì đề xuất cũng tự bỏ) */
  @IsOptional()
  @IsBoolean()
  dismissSuggestion?: boolean;

  // PERSONAL chỉ dành cho câu cá nhân của học viên (ADR-006)
  @IsOptional()
  @IsIn(BANK_STATUSES)
  status?: QuestionStatus;

  /** Gửi kèm thì thay toàn bộ danh sách phương án (giữ id những cái được gửi lại) */
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => OptionDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_OPTIONS)
  options?: OptionDto[];
}

export class ListQuestionsQuery {
  @IsOptional()
  @IsUUID()
  topicId?: string;

  @IsOptional()
  @IsEnum(QuestionType)
  type?: QuestionType;

  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @IsOptional()
  @IsIn(BANK_STATUSES)
  status?: QuestionStatus;

  /** Lọc theo cờ AI rà soát; ANY = có ít nhất một cờ */
  @IsOptional()
  @IsIn([...Object.values(ReviewFlag), 'ANY'])
  flag?: ReviewFlag | 'ANY';

  @IsOptional()
  @IsString()
  @MaxLength(200)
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
  @Max(100)
  pageSize: number = 20;
}

/** Duyệt (DRAFT → ACTIVE) hoặc loại (DRAFT → ARCHIVED) nhiều câu một lần */
export class BulkQuestionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  ids!: string[];

  @IsIn(['APPROVE', 'REJECT'])
  action!: 'APPROVE' | 'REJECT';
}
