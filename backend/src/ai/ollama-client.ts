import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  AiClient,
  AiInvalidOutputError,
  AiRequest,
  AiUnavailableError,
  AiUsageInfo,
  CHAT_TIMEOUT_MS,
  ChatInput,
  ChatTurn,
} from './ai-client';

interface OllamaChatResponse {
  message?: { content?: string };
  done?: boolean;
  prompt_eval_count?: number;
  eval_count?: number;
}

// Bài học dài vượt ngữ cảnh mặc định của Ollama thì bị cắt mất phần đầu
const NUM_CTX = 8192;
const OPTIONS = { temperature: 0.3, num_ctx: NUM_CTX };
const CHAT_MAX_TOKENS = 1024;
// shortcut: ước lượng 2 ký tự/token (tiếng Việt trên tokenizer Qwen thường 2,5–3,5), chừa
// chỗ cho câu trả lời và độ lệch; đổi sang đếm token thật (/api/tokenize) nếu vẫn bị cắt
export const CHAT_BUDGET_CHARS = (NUM_CTX - CHAT_MAX_TOKENS - 512) * 2;

/**
 * AI chạy trên máy (Ollama), miễn phí và không cần Internet. Dùng chung prompt
 * với Gemini; sinh câu hỏi ép đúng cấu trúc bằng JSON schema (tham số `format`).
 * Hiện dùng cho khung chat: bật bằng CHAT_PROVIDER=ollama.
 */
export class OllamaAiClient implements AiClient {
  private readonly logger = new Logger(OllamaAiClient.name);
  private readonly url: string;
  // Lỗi kết nối (Ollama chưa chạy, chưa tải model) xử lý lúc gọi và rơi về dự phòng
  readonly available = true;
  // Chạy trên máy, không tra cứu web
  readonly webSearch = false;
  readonly model: string;
  // Máy demo chỉ nạp được một model (4 GB VRAM): dùng chung cho mọi tác vụ
  get fastModel(): string {
    return this.model;
  }

  constructor(config: ConfigService) {
    this.url = (
      config.get<string>('OLLAMA_URL') || 'http://localhost:11434'
    ).replace(/\/+$/, '');
    this.model = config.get<string>('OLLAMA_MODEL') || 'qwen2.5:3b';
  }

  async completeJson(req: AiRequest, schema: z.ZodType) {
    // `format` ép model trả JSON theo schema (tạo từ chính schema Zod)
    const res = await this.complete(req, z.toJSONSchema(schema));
    try {
      return { json: JSON.parse(res.text) as unknown, usage: res.usage };
    } catch {
      throw new AiInvalidOutputError('AI không trả về JSON hợp lệ');
    }
  }

  /** Model trên máy trả cả bộ một lần: giao lần lượt để cùng giao diện với Gemini. */
  async streamJson(
    req: AiRequest,
    schema: z.ZodType,
    onItem: (item: unknown) => Promise<void>,
  ) {
    const { json, usage } = await this.completeJson(req, schema);
    const items = (json as { items?: unknown[] }).items;
    if (!Array.isArray(items))
      throw new AiInvalidOutputError('AI không trả về danh sách hợp lệ');
    for (const item of items) await onItem(item);
    return usage;
  }

  completeText(req: AiRequest) {
    return this.complete(req);
  }

  async chat(input: ChatInput) {
    const res = await this.post(
      {
        stream: true,
        options: { ...OPTIONS, temperature: 0.5, num_predict: CHAT_MAX_TOKENS },
        messages: [
          { role: 'system', content: input.system },
          ...fitHistory(
            input.messages,
            CHAT_BUDGET_CHARS - input.system.length,
          ),
        ],
      },
      AbortSignal.any([input.signal, AbortSignal.timeout(CHAT_TIMEOUT_MS)]),
    );
    if (!res.body) throw new AiUnavailableError('AI không trả lời');
    const usage: AiUsageInfo = {
      inputTokens: 0,
      outputTokens: 0,
      model: this.model,
    };
    let wrote = false;
    // Ollama gửi từng dòng JSON (NDJSON); một dòng có thể bị chia ở hai lần đọc
    let buffer = '';
    const decoder = new TextDecoder();
    for await (const chunk of res.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        let data: OllamaChatResponse & { error?: string };
        try {
          data = JSON.parse(line) as typeof data;
        } catch {
          throw new AiUnavailableError('AI tạm thời không phản hồi');
        }
        if (data.error)
          throw new AiUnavailableError('AI tạm thời không phản hồi');
        const delta = data.message?.content ?? '';
        if (delta) {
          wrote = true;
          input.onText(delta);
        }
        if (data.done) {
          usage.inputTokens = data.prompt_eval_count ?? 0;
          usage.outputTokens = data.eval_count ?? 0;
        }
      }
    }
    if (!wrote) throw new AiUnavailableError('AI không trả lời');
    return { usage };
  }

  /** Mọi lỗi mạng/HTTP/hết giờ/trả rỗng đều thành AiUnavailableError để dùng dự phòng. */
  private async complete(
    req: AiRequest,
    format?: object,
  ): Promise<{ text: string; usage: AiUsageInfo }> {
    // Ollama không nhận PDF: báo lỗi thay vì lặng lẽ bỏ tài liệu
    if (req.pdfBase64) {
      throw new AiUnavailableError(
        'AI chạy trên máy chưa đọc được PDF: hãy dùng file .txt/.md, chọn bài học hoặc dán nội dung',
      );
    }
    // Model nhỏ đôi khi lặp chữ không dừng: chặn số token thay vì chờ tới hết giờ
    const maxTokens = Math.min(req.maxTokens, req.tier === 'main' ? 6000 : 800);
    const res = await this.post(
      {
        stream: false,
        format,
        options: { ...OPTIONS, num_predict: maxTokens },
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.prompt },
        ],
      },
      AbortSignal.timeout(req.timeoutMs),
    );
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

  private async post(body: object, signal: AbortSignal): Promise<Response> {
    let res: Response;
    try {
      res = await fetch(`${this.url}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          // Model có chế độ suy nghĩ (vd. qwen3) chạy chậm gấp nhiều lần; model khác bỏ qua cờ này
          think: false,
          // Giữ model trong bộ nhớ lâu hơn mặc định 5 phút để buổi demo không phải nạp lại
          keep_alive: '30m',
          ...body,
        }),
        signal,
      });
    } catch (e) {
      // Người dùng đóng khung chat: để nguyên lỗi hủy cho phía gọi nhận ra
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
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
    return res;
  }
}

/**
 * Giữ các lượt gần nhất vừa ngân sách ký tự; lượt đầu gửi đi phải là câu hỏi.
 * Câu hỏi cuối luôn được giữ (cắt bớt nếu một mình đã quá dài).
 */
export function fitHistory(
  messages: ChatTurn[],
  budgetChars: number,
): ChatTurn[] {
  const kept: ChatTurn[] = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (kept.length > 0 && used + m.content.length > budgetChars) break;
    const content =
      kept.length === 0
        ? m.content.slice(0, Math.max(budgetChars, 0))
        : m.content;
    kept.unshift({ role: m.role, content });
    used += content.length;
  }
  while (kept[0]?.role === 'assistant') kept.shift();
  return kept;
}
