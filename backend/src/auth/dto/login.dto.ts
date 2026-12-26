import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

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

export class GoogleLoginDto {
  /** ID token (JWT) do Google Identity Services trả về */
  @IsString()
  @MaxLength(4096)
  credential!: string;

  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}
