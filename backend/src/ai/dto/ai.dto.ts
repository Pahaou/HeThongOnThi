import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  MinLength,
  IsBoolean,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Difficulty, QuestionType } from '../../generated/prisma/client';

/** Gửi dạng multipart (kèm file) nên số phải tự chuyển kiểu */
export class GenerateQuestionsDto {
  @IsUUID()
  topicId!: string;

  @IsEnum(Difficulty)
  difficulty!: Difficulty;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  count!: number;

  /** Dùng nội dung bài học làm tài liệu (khi không tải file) */
  @IsOptional()
  @IsUUID()
  lessonId?: string;

  /** Hoặc dán nội dung trực tiếp */
  @IsOptional()
  @IsString()
  @MaxLength(60_000)
  text?: string;

  /** Loại câu muốn sinh, gửi dạng "SINGLE,TRUE_FALSE"; bỏ trống = trộn cả ba */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  )
  @IsArray()
  @ArrayMinSize(1)
  @IsEnum(QuestionType, { each: true })
  types?: QuestionType[];
}

/** Soạn nháp nội dung một bài học; tài liệu tham khảo (file) gửi kèm nếu có */
export class DraftLessonDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  /** Yêu cầu thêm của giảng viên: ý chính, độ dài, ví dụ cần có... */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

/** Rà soát các câu chỉ định, hoặc tự chọn tối đa 20 câu chờ duyệt/nhập từ Excel chưa rà */
export class ReviewQuestionsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  questionIds?: string[];
}

export class SuggestBlueprintDto {
  /** Mục tiêu đề bằng lời, vd. "ôn cuối kỳ, nặng phần HTTP" */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  goal?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(100)
  totalQuestions?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(180)
  durationMin?: number;
}

/** Sinh bù câu cho một ô thiếu của ma trận, tài liệu là nội dung bài học của khóa */
export class FillGapDto {
  @IsUUID()
  topicId!: string;

  @IsEnum(Difficulty)
  difficulty!: Difficulty;

  @IsInt()
  @Min(1)
  @Max(20)
  count!: number;
}

/** Học viên tự soạn bộ câu bằng AI từ bài học đã ghi danh hoặc tài liệu riêng */
export class CreatePersonalSetDto {
  @IsUUID()
  courseId!: string;

  @IsUUID()
  topicId!: string;

  @IsEnum(Difficulty)
  difficulty!: Difficulty;

  @IsInt()
  @Min(1)
  @Max(15)
  count!: number;

  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

export class ReportQuestionDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class AiMockDto {
  @IsUUID()
  courseId!: string;

  /** vd. "30 câu, 45 phút, tập trung HTTP và CSS, khó vừa" */
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  request!: string;

  @IsOptional()
  @IsBoolean()
  includePersonal?: boolean;
}

export class WeaknessMockDto {
  @IsUUID()
  courseId!: string;
}

/** Trang đang mở; server tự lấy nội dung sau khi kiểm tra quyền */
export class ChatContextDto {
  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @IsOptional()
  @IsUUID()
  practiceAttemptId?: string;
}

/** Một câu hỏi; lịch sử hội thoại lưu ở server */
export class ChatDto {
  /** Bỏ trống: bắt đầu cuộc trò chuyện mới */
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  message!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ChatContextDto)
  context?: ChatContextDto;
}
