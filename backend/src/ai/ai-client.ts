import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

export const AI_CLIENT = Symbol('AI_CLIENT');
/** Client riêng cho khung chat: Ollama khi CHAT_PROVIDER=ollama, còn lại dùng chung AI_CLIENT. */
export const CHAT_AI_CLIENT = Symbol('CHAT_AI_CLIENT');
// Model mặc định theo tác vụ (ADR-006); đổi bằng GEMINI_MODEL / GEMINI_MODEL_FAST
export const DEFAULT_MODEL = 'gemini-3.8-flash';
export const DEFAULT_FAST_MODEL = 'gemini-3.5-flash-lite';

/** AI không dùng được lúc này (chưa cấu hình, lỗi mạng, hết giờ, từ chối, sai định dạng). */
export class AiUnavailableError extends Error {}

/** Thông điệp khi Gemini trả 429 (vượt hạn mức) */
export const AI_OVERLOADED_MESSAGE = 'AI đang quá tải, thử lại sau';

/**
 * AI có trả lời nhưng không đúng cấu trúc yêu cầu (JSON hỏng, thiếu trường, sai giá trị).
 * Là một dạng AiUnavailableError nên mọi chỗ đang dùng dự phòng vẫn bắt được.
 */
export class AiInvalidOutputError extends AiUnavailableError {}

/** Câu khi AI chưa bật; hiện cho cả học viên nên không nêu tên biến cấu hình. */
export const AI_DISABLED_MESSAGE = 'Tính năng AI chưa được bật';

export interface AiUsageInfo {
  inputTokens: number;
  outputTokens: number;
  /** Model đã cấu hình và được gọi (khớp ai.model/ai.fastModel để tra cache) */
  model: string;
}

/** main: tác vụ nặng (sinh câu, rà soát, chat). fast: tác vụ ngắn (giải thích, tóm tắt). */
export type AiTier = 'main' | 'fast';

/** Một lần hỏi AI, dùng chung cho mọi nhà cung cấp. */
export interface AiRequest {
  /** Tên tính năng, để log và để bản AI giả trong test biết trả gì */
  task: string;
  tier: AiTier;
  system: string;
  prompt: string;
  /** Tài liệu PDF dạng base64 */
  pdfBase64?: string;
  maxTokens: number;
  timeoutMs: number;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatInput {
  messages: ChatTurn[];
  system: string;
  /** Nhận từng đoạn chữ ngay khi AI viết ra */
  onText: (delta: string) => void;
  signal: AbortSignal;
}

/** Ranh giới duy nhất gọi AI; test thay bằng bản giả qua token AI_CLIENT. */
export interface AiClient {
  readonly available: boolean;
  /** Model cho tác vụ nặng: sinh câu hỏi, rà soát, ma trận đề, chat */
  readonly model: string;
  /** Model cho tác vụ ngắn: giải thích, lời khuyên, tóm tắt */
  readonly fastModel: string;
  /** Chat có tra cứu web được không */
  readonly webSearch: boolean;
  /**
   * Trả JSON đã parse nhưng CHƯA kiểm tra: schema chỉ để ép model trả đúng
   * dạng. Kiểm tra từng phần tử nằm ở askJson/askList (ai-tasks.ts).
   */
  completeJson(
    req: AiRequest,
    schema: z.ZodType,
  ): Promise<{ json: unknown; usage: AiUsageInfo }>;
  completeText(req: AiRequest): Promise<{ text: string; usage: AiUsageInfo }>;
  chat(input: ChatInput): Promise<{ usage: AiUsageInfo }>;
}

// Chat trả lời dài nên cho lâu hơn; chữ vẫn hiện dần trong lúc chờ
export const CHAT_TIMEOUT_MS = 180_000;

const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
// finishReason nghĩa là nội dung bị chặn (an toàn, trích nguyên văn, dữ liệu cá nhân...)
const BLOCKED = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'RECITATION',
]);
// Chờ trước khi thử lại lỗi tạm thời (429/5xx/mạng)
const RETRY_DELAY_MS = 500;

interface GeminiResponse {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
  }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
  modelVersion?: string;
}

class GeminiHttpError extends Error {
  // Không giữ body phản hồi: có thể lặp lại nội dung prompt
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** Gemini API qua REST (fetch sẵn có của Node), bật bằng GEMINI_API_KEY. */
@Injectable()
export class GeminiAiClient implements AiClient {
  private readonly logger = new Logger(GeminiAiClient.name);
  private readonly apiKey: string;
  readonly available: boolean;
  // Google Search grounding không có ở gói miễn phí
  readonly webSearch = false;
  readonly model: string;
  readonly fastModel: string;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('GEMINI_API_KEY') ?? '';
    this.model = config.get<string>('GEMINI_MODEL') || DEFAULT_MODEL;
    this.fastModel =
      config.get<string>('GEMINI_MODEL_FAST') || DEFAULT_FAST_MODEL;
    this.available = !!this.apiKey;
  }

  async completeJson(req: AiRequest, schema: z.ZodType) {
    // Schema chỉ để ép model trả đúng dạng; tự parse để một phần tử hỏng không làm hỏng cả bộ
    const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
    delete jsonSchema.$schema;
    const { text, usage } = await this.complete(req, {
      responseMimeType: 'application/json',
      responseJsonSchema: jsonSchema,
    });
    try {
      return { json: JSON.parse(text) as unknown, usage };
    } catch {
      throw new AiInvalidOutputError('AI không trả về JSON hợp lệ');
    }
  }

  completeText(req: AiRequest) {
    return this.complete(req);
  }

  async chat(input: ChatInput) {
    const usage: AiUsageInfo = {
      inputTokens: 0,
      outputTokens: 0,
      model: this.model,
    };
    let wrote = false;
    const handle = (line: string) => {
      // SSE: chỉ dòng `data:` mang dữ liệu; dòng trống, `event:`, chú thích thì bỏ qua
      if (!line.startsWith('data:')) return;
      const data = JSON.parse(line.slice(5)) as GeminiResponse;
      const candidate = data.candidates?.[0];
      if (
        data.promptFeedback?.blockReason ||
        BLOCKED.has(candidate?.finishReason ?? '')
      ) {
        throw new AiUnavailableError('AI từ chối trả lời câu này');
      }
      const delta = partsText(data);
      if (delta) {
        wrote = true;
        input.onText(delta);
      }
      // Sự kiện sau mang số token cộng dồn: lấy sự kiện cuối
      if (data.usageMetadata) Object.assign(usage, usageOf(data, this.model));
    };
    await this.call(async () => {
      const res = await this.post(
        `${this.model}:streamGenerateContent?alt=sse`,
        {
          systemInstruction: { parts: [{ text: input.system }] },
          contents: input.messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          generationConfig: {
            maxOutputTokens: 16000,
            thinkingConfig: { thinkingLevel: 'LOW' },
          },
        },
        AbortSignal.any([input.signal, AbortSignal.timeout(CHAT_TIMEOUT_MS)]),
      );
      if (!res.body) throw new AiUnavailableError('AI không trả lời');
      // Một dòng có thể bị chia ở hai lần đọc: giữ phần dở lại cho lần sau
      let buffer = '';
      const decoder = new TextDecoder();
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach((line) => handle(line.trim()));
      }
      handle((buffer + decoder.decode()).trim());
    }, input.signal);
    if (!wrote) throw new AiUnavailableError('AI không trả lời');
    return { usage };
  }

  private complete(
    req: AiRequest,
    format: object = {},
  ): Promise<{ text: string; usage: AiUsageInfo }> {
    const model = req.tier === 'main' ? this.model : this.fastModel;
    const parts: object[] = [];
    if (req.pdfBase64) {
      parts.push({
        inlineData: { mimeType: 'application/pdf', data: req.pdfBase64 },
      });
    }
    parts.push({ text: req.prompt });
    return this.call(async () => {
      const res = await this.post(
        `${model}:generateContent`,
        {
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts }],
          generationConfig: {
            maxOutputTokens: req.maxTokens,
            thinkingConfig: {
              thinkingLevel: req.tier === 'main' ? 'LOW' : 'MINIMAL',
            },
            ...format,
          },
        },
        AbortSignal.timeout(req.timeoutMs),
      );
      const data = (await res.json()) as GeminiResponse;
      return { text: textOf(data), usage: usageOf(data, model) };
    });
  }

  /** Gửi một yêu cầu; thử lại 1 lần cho 429/5xx/lỗi mạng (không thử lại khi đã hủy/hết giờ). */
  private async post(
    path: string,
    body: object,
    signal: AbortSignal,
  ): Promise<Response> {
    const init: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify(body),
      signal,
    };
    for (let attempt = 0; ; attempt++) {
      let error: unknown;
      try {
        const res = await fetch(`${API_URL}/${path}`, init);
        if (res.ok) return res;
        error = new GeminiHttpError(res.status);
        if (res.status !== 429 && res.status < 500) throw error;
      } catch (e) {
        if (e === error || signal.aborted) throw e;
        error = e;
      }
      if (attempt > 0) throw error;
      await sleep(RETRY_DELAY_MS);
    }
  }

  /** Gom mọi lỗi API/mạng/hết giờ thành AiUnavailableError để phía nghiệp vụ dùng dự phòng. */
  private async call<T>(
    fn: () => Promise<T>,
    userSignal?: AbortSignal,
  ): Promise<T> {
    if (!this.available) throw new AiUnavailableError(AI_DISABLED_MESSAGE);
    try {
      return await fn();
    } catch (e) {
      if (e instanceof AiUnavailableError) throw e;
      // Người dùng đóng khung chat: để nguyên lỗi hủy cho phía gọi nhận ra
      if (userSignal?.aborted) throw e;
      if ((e as Error)?.name === 'TimeoutError') {
        throw new AiUnavailableError('AI phản hồi quá lâu');
      }
      if (e instanceof GeminiHttpError && e.status === 429) {
        throw new AiUnavailableError(AI_OVERLOADED_MESSAGE);
      }
      // Chỉ log mã HTTP hoặc tên lỗi: thông điệp lỗi/body có thể lặp lại nội dung prompt hay câu trả lời
      const what =
        e instanceof GeminiHttpError ? e.message : (e as Error)?.name;
      this.logger.warn(`Gemini API lỗi: ${what}`);
      throw new AiUnavailableError('AI tạm thời không phản hồi');
    }
  }
}

function partsText(data: GeminiResponse): string {
  // Chỉ lấy text trả lời: bỏ phần suy nghĩ (thought) và thoughtSignature
  return (data.candidates?.[0]?.content?.parts ?? [])
    .map((p) => (p.thought ? '' : (p.text ?? '')))
    .join('');
}

function usageOf(data: GeminiResponse, model: string): AiUsageInfo {
  const u = data.usageMetadata;
  return {
    inputTokens: u?.promptTokenCount ?? 0,
    outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
    // Tên model đã cấu hình (khoá so khớp cache/review), không dùng modelVersion do API trả về
    model,
  };
}

/** Lấy text; bị chặn, hết token hoặc rỗng thì coi như AI không dùng được. */
function textOf(data: GeminiResponse): string {
  const reason = data.candidates?.[0]?.finishReason ?? '';
  if (data.promptFeedback?.blockReason || BLOCKED.has(reason))
    throw new AiUnavailableError('AI từ chối trả lời');
  if (reason === 'MAX_TOKENS')
    throw new AiInvalidOutputError('AI trả lời quá dài, bị cắt giữa chừng');
  const text = partsText(data).trim();
  if (!text) throw new AiUnavailableError('AI không trả lời');
  return text;
}
