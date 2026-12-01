import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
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

/** Rà soát các câu chỉ định, hoặc tự chọn tối đa 20 câu chờ duyệt/nhập từ Excel chưa rà */
export class ReviewQuestionsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  questionIds?: string[];
}

export class ChatTurnDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @MaxLength(8000)
  content!: string;
}

/** Lịch sử chat do trình duyệt giữ, gửi lại mỗi lượt (server không lưu) */
export class ChatDto {
  @IsArray()
  @ArrayMinSize(1)
  // shortcut: chỉ giữ 30 lượt gần nhất; cần nhớ dài hơn thì lưu hội thoại vào DB
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  messages!: ChatTurnDto[];
}
