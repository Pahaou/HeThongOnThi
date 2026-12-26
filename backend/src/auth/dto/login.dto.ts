import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Role } from '../../generated/prisma/client';
import { SELF_ROLES } from './register.dto';

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MaxLength(72)
  password!: string;

  /** Ghi nhớ đăng nhập; bỏ trống coi như có, giữ hành vi cũ của API */
  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}

export class SocialCodeDto {
  /** ID token của Google hoặc access token của Facebook */
  @IsString()
  @MaxLength(4096)
  credential!: string;
}

export class SocialLoginDto extends SocialCodeDto {
  @IsOptional()
  @IsBoolean()
  remember?: boolean;

  /** Người mới chọn vai trò */
  @IsOptional()
  @IsIn(SELF_ROLES)
  role?: Role;

  /** Email đã có tài khoản: mật khẩu cũ hoặc mã gửi qua email để liên kết */
  @IsOptional()
  @IsString()
  @MaxLength(72)
  password?: string;

  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'Mã xác minh gồm 6 chữ số' })
  code?: string;
}
