import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { createReadStream } from 'node:fs';
import { access } from 'node:fs/promises';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import { IMAGE_NAME, UpdateSiteDto } from './site.dto';
import { MAX_SITE_IMAGE_BYTES, SiteService } from './site.service';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

@Controller('site')
export class SiteController {
  constructor(private readonly site: SiteService) {}

  /** Logo, khẩu hiệu, banner: ai cũng xem được (hiện ở đầu trang và trang chủ) */
  @Public()
  @Get()
  get() {
    return this.site.get();
  }

  @Roles(Role.ADMIN)
  @Put()
  update(@Body() dto: UpdateSiteDto) {
    return this.site.update(dto);
  }

  @Roles(Role.ADMIN)
  @Post('images')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_SITE_IMAGE_BYTES, files: 1 },
    }),
  )
  upload(@UploadedFile() file: Express.Multer.File | undefined) {
    return this.site.saveImage(file);
  }

  @Public()
  @Get('files/:name')
  async file(
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    // Regex chặn mọi tên lạ (../, đuôi khác), nên không thể đọc file ngoài thư mục ảnh
    if (!IMAGE_NAME.test(name)) throw new NotFoundException();
    const path = this.site.path(name);
    await access(path).catch(() => {
      throw new NotFoundException();
    });
    // Tên file ngẫu nhiên và không bao giờ bị ghi đè, nên cache lâu được
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(createReadStream(path), {
      type: MIME[name.split('.').pop()!],
    });
  }
}
