import {
  ArrayMaxSize,
  ArrayUnique,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CHAPTER_CHECK_COUNT } from '../course-access';

export class ChapterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;
}

/** Câu cố định của bài kiểm tra chương; lưu dần được, đủ 10 mới gửi duyệt được. */
export class ChapterQuestionsDto {
  @IsUUID('all', { each: true })
  @ArrayUnique()
  @ArrayMaxSize(CHAPTER_CHECK_COUNT)
  questionIds!: string[];
}

/** Danh sách id theo thứ tự mới; phải chứa đủ mọi phần tử hiện có. */
export class ReorderDto {
  @IsUUID('all', { each: true })
  @ArrayUnique()
  ids!: string[];
}
