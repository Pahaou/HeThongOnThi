import { HttpException, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';

/**
 * Trả kết quả dần dạng SSE: `send` gửi từng sự kiện, xong thì gửi `done` kèm giá
 * trị trả về của `run`. Lỗi trước sự kiện đầu tiên vẫn là lỗi HTTP bình thường
 * (403, 429, 503...); lỗi giữa chừng gửi sự kiện `error`. Client ngắt kết nối thì
 * `signal` bị hủy.
 */
export async function respondSse(
  res: Response,
  run: (
    send: (event: string, data: unknown) => void,
    signal: AbortSignal,
  ) => Promise<unknown>,
) {
  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abort.abort(new Error('Người dùng đã hủy'));
  });
  const send = (event: string, data: unknown) => {
    if (res.destroyed) return;
    if (!res.headersSent) {
      res.status(HttpStatus.CREATED).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        // Nginx và proxy tương tự không gom lại thành một cục
        'X-Accel-Buffering': 'no',
      });
    }
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  try {
    send('done', await run(send, abort.signal));
  } catch (e) {
    // Không còn ai nhận lỗi
    if (abort.signal.aborted) return;
    if (!res.headersSent) throw e;
    send('error', {
      // Lỗi khác (DB...) có thể lộ chi tiết nội bộ
      message:
        e instanceof HttpException ? e.message : 'AI tạm thời không phản hồi',
    });
  }
  res.end();
}
