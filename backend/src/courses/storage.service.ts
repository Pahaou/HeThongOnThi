import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';

export function uploadDir(config: ConfigService): string {
  return resolve(config.get<string>('UPLOAD_DIR') ?? 'uploads');
}

/** Lưu file đính kèm trên đĩa local. Đổi sang S3/MinIO chỉ cần sửa lớp này. */
@Injectable()
export class StorageService implements OnModuleInit {
  readonly dir: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.dir = uploadDir(config);
  }

  async onModuleInit() {
    await mkdir(this.dir, { recursive: true });
  }

  path(storageKey: string): string {
    return resolve(this.dir, storageKey);
  }

  /** Xóa file không còn tài liệu nào dùng (bản sửa và khóa gốc chung file), bỏ qua file đã mất. */
  async remove(storageKeys: string[]): Promise<void> {
    const used = await this.prisma.attachment.findMany({
      where: { storageKey: { in: storageKeys } },
      select: { storageKey: true },
    });
    const keep = new Set(used.map((a) => a.storageKey));
    const unused = storageKeys.filter((key) => !keep.has(key));
    await Promise.all(
      unused.map((key) =>
        unlink(this.path(key)).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== 'ENOENT') throw e;
        }),
      ),
    );
  }
}
