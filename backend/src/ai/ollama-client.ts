import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  AiClient,
  AiInvalidOutputError,
  AiRequest,
  AiUnavailableError,
  AiUsageInfo,
} from './ai-client';

interface OllamaChatResponse {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
}

/**
 * AI chạy trên máy (Ollama), miễn phí và không cần Internet. Dùng chung prompt
 * với Claude; sinh câu hỏi ép đúng cấu trúc bằng JSON schema (tham số `format`).
 * Bật bằng AI_PROVIDER=ollama, xem README.
 */
export class OllamaAiClient implements AiClient {
  private readonly logger = new Logger(OllamaAiClient.name);
  private readonly url: string;
  // Lỗi kết nối (Ollama chưa chạy, chưa tải model) xử lý lúc gọi và rơi về dự phòng
  readonly available = true;
  readonly model: string;
  // Máy demo chỉ nạp được một model (4 GB VRAM): dùng chung cho mọi tác vụ
  get fastModel(): string {
    return this.model;
  }

  constructor(config: ConfigService) {
    this.url = (
      config.get<string>('OLLAMA_URL') ?? 'http://localhost:11434'
    ).replace(/\/+$/, '');
    this.model = config.get<string>('OLLAMA_MODEL') ?? 'qwen2.5:3b';
  }

  async completeJson(req: AiRequest, schema: z.ZodType) {
    if (req.pdfBase64) {
      throw new AiUnavailableError(
        'AI chạy trên máy chưa đọc được PDF: hãy chọn bài học hoặc dán nội dung',
      );
    }
    // `format` ép model trả JSON theo schema (tạo từ chính schema Zod)
    const res = await this.complete(req, z.toJSONSchema(schema));
    try {
      return { json: JSON.parse(res.text) as unknown, usage: res.usage };
    } catch {
      throw new AiInvalidOutputError('AI không trả về JSON hợp lệ');
    }
  }

  completeText(req: AiRequest) {
    return this.complete(req);
  }

  // shortcut: chat nhiều lượt + tra web chỉ có trên Claude API; viết bản Ollama nếu cần chạy offline
  chat(): Promise<{ usage: AiUsageInfo }> {
    return Promise.reject(
      new AiUnavailableError('Trợ lý chat cần Claude API (ANTHROPIC_API_KEY)'),
    );
  }

  /** Mọi lỗi mạng/HTTP/hết giờ/trả rỗng đều thành AiUnavailableError để dùng dự phòng. */
  private async complete(
    req: AiRequest,
    format?: object,
  ): Promise<{ text: string; usage: AiUsageInfo }> {
    // Model nhỏ đôi khi lặp chữ không dừng: chặn số token thay vì chờ tới hết giờ
    const maxTokens = Math.min(req.maxTokens, req.tier === 'main' ? 6000 : 800);
    let res: Response;
    try {
      res = await fetch(`${this.url}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format,
          // Model có chế độ suy nghĩ (vd. qwen3) chạy chậm gấp nhiều lần; model khác bỏ qua cờ này
          think: false,
          // Giữ model trong bộ nhớ lâu hơn mặc định 5 phút để buổi demo không phải nạp lại
          keep_alive: '30m',
          // Bài học dài vượt ngữ cảnh mặc định của Ollama thì bị cắt mất phần đầu
          options: { temperature: 0.3, num_ctx: 8192, num_predict: maxTokens },
          messages: [
            { role: 'system', content: req.system },
            { role: 'user', content: req.prompt },
          ],
        }),
        signal: AbortSignal.timeout(req.timeoutMs),
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'TimeoutError') {
        throw new AiUnavailableError('AI phản hồi quá lâu');
      }
      this.logger.warn(`Không gọi được Ollama tại ${this.url}: ${String(e)}`);
      throw new AiUnavailableError('AI tạm thời không phản hồi');
    }
    if (!res.ok) {
      this.logger.warn(`Ollama lỗi ${res.status}: ${await res.text()}`);
      throw new AiUnavailableError('AI tạm thời không phản hồi');
    }
    const data = (await res.json()) as OllamaChatResponse;
    const text = data.message?.content?.trim() ?? '';
    if (!text) throw new AiUnavailableError('AI không trả lời');
    return {
      text,
      usage: {
        inputTokens: data.prompt_eval_count ?? 0,
        outputTokens: data.eval_count ?? 0,
        model: this.model,
      },
    };
  }
}
