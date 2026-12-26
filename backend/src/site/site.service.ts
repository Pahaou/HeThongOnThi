import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uploadDir } from '../courses/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateSiteDto } from './site.dto';

interface StoredBanner {
  image: string;
  link: string | null;
}

/** Nhận diện ảnh theo byte đầu file, không tin tên hay mimetype client gửi. Không nhận SVG vì có thể chứa script. */
export function sniffImage(buf: Buffer): 'png' | 'jpg' | 'gif' | 'webp' | null {
  if (buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])))
    return 'png';
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buf.subarray(0, 4).toString('latin1') === 'GIF8') return 'gif';
  if (
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  )
    return 'webp';
  return null;
}

export async function storeImage(dir: string, file: { buffer: Buffer }) {
  const ext = sniffImage(file.buffer);
  if (!ext) {
    throw new BadRequestException('Chỉ nhận ảnh PNG, JPG, WEBP hoặc GIF');
  }
  const name = `${randomUUID()}.${ext}`;
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), file.buffer);
  return name;
}

export const removeImage = (dir: string, name: string) =>
  unlink(join(dir, name)).catch(() => undefined);

/** Ảnh công khai (giao diện, avatar) nằm riêng trong UPLOAD_DIR/site, tách khỏi file đính kèm bài học */
export const publicImageDir = (config: ConfigService) =>
  join(uploadDir(config), 'site');

const fileUrl = (name: string) => `/api/site/files/${name}`;

@Injectable()
export class SiteService {
  readonly dir: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.dir = publicImageDir(config);
  }

  async get() {
    const s = await this.prisma.siteSetting.findUnique({ where: { id: 1 } });
    const banners = (s?.banners ?? []) as unknown as StoredBanner[];
    return {
      logo: s?.logoKey ?? null,
      logoUrl: s?.logoKey ? fileUrl(s.logoKey) : null,
      slogan: s?.slogan ?? '',
      banners: banners.map((b) => ({ ...b, imageUrl: fileUrl(b.image) })),
    };
  }

  async update(dto: UpdateSiteDto) {
    const banners: StoredBanner[] = dto.banners.map((b) => ({
      image: b.image,
      link: b.link?.trim() || null,
    }));
    const keep = new Set([
      ...(dto.logo ? [dto.logo] : []),
      ...banners.map((b) => b.image),
    ]);
    // Chỉ nhận ảnh đã tải lên qua /site/images, tránh lưu tên file không có thật
    for (const name of keep) {
      await access(join(this.dir, name)).catch(() => {
        throw new BadRequestException(`Không tìm thấy ảnh ${name}`);
      });
    }

    const old = await this.get();
    const data = {
      logoKey: dto.logo ?? null,
      slogan: dto.slogan.trim(),
      banners: banners as unknown as object[],
    };
    await this.prisma.siteSetting.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
    });

    // Xóa ảnh cũ không còn dùng.
    // shortcut: ảnh tải lên nhưng admin không bấm Lưu thì nằm lại trên đĩa; thêm job dọn định kỳ nếu thư mục phình to.
    const unused = [old.logo, ...old.banners.map((b) => b.image)].filter(
      (n): n is string => !!n && !keep.has(n),
    );
    await Promise.all(unused.map((n) => removeImage(this.dir, n)));
    return this.get();
  }

  async saveImage(file: Express.Multer.File | undefined) {
    if (!file) throw new BadRequestException('Chưa chọn ảnh');
    const name = await storeImage(this.dir, file);
    return { name, url: fileUrl(name) };
  }

  path(name: string): string {
    return join(this.dir, name);
  }
}
