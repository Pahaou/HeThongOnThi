import { UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Nhận một ảnh ở trường `file`, tối đa 5MB. Loại ảnh do storeImage kiểm theo nội dung. */
export const OneImage = () =>
  UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    }),
  );
