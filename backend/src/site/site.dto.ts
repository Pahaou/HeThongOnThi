import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** Tên file do chính server sinh ra lúc tải ảnh lên: uuid + đuôi ảnh */
export const IMAGE_NAME = /^[0-9a-f-]{36}\.(png|jpg|webp|gif)$/;

class BannerDto {
  @Matches(IMAGE_NAME)
  image!: string;

  /** Chỉ nhận link http(s) hoặc đường dẫn nội bộ "/...", chặn javascript: */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Matches(/^(https?:\/\/|\/(?!\/))/, {
    message: 'Link phải bắt đầu bằng http://, https:// hoặc /',
  })
  link?: string;
}

export class UpdateSiteDto {
  @IsOptional()
  @Matches(IMAGE_NAME)
  logo?: string;

  @IsString()
  @MaxLength(120)
  slogan!: string;

  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => BannerDto)
  banners!: BannerDto[];
}
