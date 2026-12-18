import { setTimeout } from 'node:timers/promises';
import {
  type AiClient,
  type AiRequest,
  AiUnavailableError,
  type ChatInput,
} from '../src/ai/ai-client';

export const fakeUsage = { inputTokens: 100, outputTokens: 50, model: 'fake' };

export function sseEvents<T>(text: string): { event: string; data: T }[] {
  return text
    .trim()
    .split(/\r?\n\r?\n/)
    .flatMap((block) => {
      const event = block.match(/^event:\s*(.+)$/m)?.[1];
      const data = block.match(/^data:\s*(.+)$/m)?.[1];
      return event && data ? [{ event, data: JSON.parse(data) as T }] : [];
    });
}

/**
 * AI giả cho e2e: không gọi AI thật. Trả lời theo `task` của từng lần hỏi:
 * - `json[task]`: JSON thô trả về (có thể cố tình sai schema để thử kiểm tra)
 * - `text[task]`: văn bản trả về
 * Bật `failing` để thử phương án dự phòng.
 */
export class FakeAi implements AiClient {
  model = 'fake';
  fastModel = 'fake';
  available = true;
  webSearch = true;
  failing = false;
  /** streamJson nghỉ trước mỗi phần tử, chat nghỉ trước chữ đầu tiên; ngắt sau khi đã giao số phần tử này */
  itemDelayMs = 0;
  failAfter = Infinity;
  streamed = 0;
  json: Record<string, unknown> = {};
  text: Record<string, string> = {};
  /** Lần hỏi gần nhất theo task */
  last: Record<string, AiRequest | undefined> = {};
  lastChat?: ChatInput;
  private calls: Record<string, number> = {};

  count(task: string): number {
    return this.calls[task] ?? 0;
  }

  private hit(task: string) {
    this.calls[task] = this.count(task) + 1;
    if (this.failing) throw new AiUnavailableError('AI phản hồi quá lâu');
  }

  completeJson(req: AiRequest) {
    this.last[req.task] = req;
    this.hit(req.task);
    return Promise.resolve({ json: this.json[req.task], usage: fakeUsage });
  }

  async streamJson(
    req: AiRequest,
    _schema: import('zod').ZodType,
    onItem: (item: unknown) => Promise<void>,
  ) {
    this.last[req.task] = req;
    this.hit(req.task);
    const items = (this.json[req.task] as { items?: unknown[] } | undefined)
      ?.items;
    if (!Array.isArray(items))
      throw new AiUnavailableError('AI không trả về danh sách');
    this.streamed = 0;
    try {
      for (const item of items) {
        await setTimeout(this.itemDelayMs, undefined, { signal: req.signal });
        if (this.streamed >= this.failAfter)
          throw new AiUnavailableError('AI tạm thời không phản hồi');
        await onItem(item);
        this.streamed++;
      }
    } catch (e) {
      // Như client thật: hủy thì ném đúng lý do hủy, lỗi nào cũng kèm token đã tốn
      throw Object.assign(
        (req.signal?.aborted ? req.signal.reason : e) as Error,
        { usage: fakeUsage },
      );
    }
    return fakeUsage;
  }

  completeText(req: AiRequest) {
    this.last[req.task] = req;
    this.hit(req.task);
    return Promise.resolve({
      text: this.text[req.task] ?? `Trả lời từ AI (${req.task})`,
      usage: fakeUsage,
    });
  }

  async chat(input: ChatInput) {
    this.lastChat = input;
    this.hit('CHAT');
    await setTimeout(this.itemDelayMs, undefined, { signal: input.signal });
    input.onText('Xin ');
    input.onText('chào');
    return { usage: fakeUsage };
  }
}
