import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  fullName?: string;

  /** Lớp đang học, chỉ học viên khai */
  @IsOptional()
  @IsInt()
  @Min(6)
  @Max(12)
  grade?: number;
}

export class ChangePasswordDto {
  @IsString()
  @MaxLength(72)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72) // bcrypt chỉ dùng 72 byte đầu
  newPassword!: string;
}
