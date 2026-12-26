import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '../../generated/prisma/client';

/** Vai trò được tự chọn; quản trị viên thì không */
export const SELF_ROLES = [Role.STUDENT, Role.INSTRUCTOR];

export class RegisterDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72) // bcrypt chỉ dùng 72 byte đầu
  password!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  fullName!: string;
}

export class SelfRegisterDto extends RegisterDto {
  /** Bỏ trống là học viên; giảng viên phải chờ admin duyệt */
  @IsOptional()
  @IsIn(SELF_ROLES)
  role?: Role;
}
