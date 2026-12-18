import {
  ArrayMaxSize,
  ArrayUnique,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreatePathDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;
}

export class UpdatePathDto {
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
  @IsBoolean()
  published?: boolean;
}

/** Danh sách khóa học của lộ trình theo đúng thứ tự, thay cho danh sách cũ. */
export class SetPathCoursesDto {
  @IsUUID('all', { each: true })
  @ArrayUnique()
  @ArrayMaxSize(50)
  courseIds!: string[];
}

const MIN_SCORES = Array.from({ length: 21 }, (_, i) => i / 2);

/** Mở khóa khi điểm dự đoán cao nhất ở khóa liền trước đạt minScore; null = bỏ luật. */
export class UnlockRuleDto {
  @ValidateIf((o: UnlockRuleDto) => o.minScore !== null)
  // IsDivisibleBy(0.5) không dùng được: validator.js làm tròn số chia về số nguyên
  @IsIn(MIN_SCORES, { message: 'minScore phải từ 0 đến 10, bước 0,5' })
  minScore!: number | null;
}
