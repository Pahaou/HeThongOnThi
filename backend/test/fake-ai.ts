import {
  type AiClient,
  type AiRequest,
  AiUnavailableError,
  type ChatInput,
} from '../src/ai/ai-client';

export const fakeUsage = { inputTokens: 100, outputTokens: 50, model: 'fake' };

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

  completeText(req: AiRequest) {
    this.last[req.task] = req;
    this.hit(req.task);
    return Promise.resolve({
      text: this.text[req.task] ?? `Trả lời từ AI (${req.task})`,
      usage: fakeUsage,
    });
  }

  chat(input: ChatInput) {
    this.lastChat = input;
    this.hit('CHAT');
    input.onText('Xin ');
    input.onText('chào');
    return Promise.resolve({ usage: fakeUsage });
  }
}
