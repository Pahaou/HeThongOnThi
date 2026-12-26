import { BadRequestException } from '@nestjs/common';
import { isURL } from 'class-validator';
import { LessonType } from '../generated/prisma/client';
import { DraftContentDto } from './dto/draft.dto';

/** Kiểm bản nháp đã đủ để tạo khóa và đổi sang dữ liệu ghi DB, giữ đúng thứ tự chương và bài. */
export function readyChapters(content: DraftContentDto) {
  const fail = (message: string): never => {
    throw new BadRequestException(message);
  };
  if (!content.title?.trim()) fail('Nhập tên khóa học');
  return (content.chapters ?? []).map((ch, c) => {
    if (!ch.title.trim()) fail(`Nhập tên chương ${c + 1}`);
    return {
      title: ch.title.trim(),
      position: c,
      lessons: {
        create: ch.lessons.map((l, i) => {
          const at = `mục ${i + 1} của chương ${c + 1}`;
          const isVideo = l.type === LessonType.VIDEO;
          if (!l.title.trim()) fail(`Nhập tiêu đề ${at}`);
          if (
            isVideo &&
            !isURL(l.videoUrl, {
              protocols: ['http', 'https'],
              require_protocol: true,
            })
          ) {
            fail(`Link video ở ${at} không hợp lệ`);
          }
          return {
            type: l.type,
            title: l.title.trim(),
            videoUrl: isVideo ? l.videoUrl : null,
            content: l.content,
            importantNote: l.importantNote,
            durationSec: l.durationSec,
            position: i,
          };
        }),
      },
    };
  });
}
