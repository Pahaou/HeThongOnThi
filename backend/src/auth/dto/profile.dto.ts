import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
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

  /** Avatar biển; ảnh riêng thì tải lên qua POST /auth/me/avatar */
  @IsOptional()
  @Matches(/^sea:([1-9]|1[0-2])$/)
  avatar?: string;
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
