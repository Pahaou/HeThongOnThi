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
export class AiUnavailableError extends Error {
  usage?: AiUsageInfo;
}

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
  /** Mức suy nghĩ; bỏ trống: LOW cho tier main, MINIMAL cho tier fast */
  thinkingLevel?: 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH';
  /** Người dùng hủy giữa chừng (chỉ streamJson); lỗi hủy được ném nguyên dạng */
  signal?: AbortSignal;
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
  /**
   * Như completeJson với schema `{ items: [...] }`, nhưng giao từng phần tử ngay
   * khi AI viết xong. Phần tử cũng CHƯA kiểm tra schema. Lỗi ném ra có kèm
   * `usage` nếu đã tốn token.
   */
  streamJson(
    req: AiRequest,
    schema: z.ZodType,
    onItem: (item: unknown) => Promise<void>,
  ): Promise<AiUsageInfo>;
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

function thinkingLevelFor(
  model: string,
  requested: AiRequest['thinkingLevel'],
  tier: AiTier,
) {
  const level = requested ?? (tier === 'main' ? 'LOW' : 'MINIMAL');
  // gemini-3.8-flash trả HTTP 400 khi gửi MINIMAL; LOW là mức thấp nhất model này nhận
  return model === 'gemini-3.8-flash' && level === 'MINIMAL' ? 'LOW' : level;
}

interface GeminiResponse {
  error?: { code?: number };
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

/** Tách từng phần tử của mảng JSON đầu tiên trong chuỗi đến dần từng đoạn. */
class JsonArrayItemParser {
  private source = '';
  private cursor = 0;
  private start = -1;
  private arrayStart = -1;
  private depth = 0;
  private inString = false;
  private escaped = false;
  private primitive = false;
  private closed = false;

  constructor(private readonly onItem: (item: unknown) => Promise<void>) {}

  async push(delta: string) {
    this.source += delta;
    if (this.arrayStart < 0) {
      const index = this.source.indexOf('[', this.cursor);
      if (index < 0) {
        this.cursor = Math.max(0, this.source.length - 1);
        return;
      }
      this.arrayStart = index;
      this.cursor = index + 1;
    }
    for (; this.cursor < this.source.length && !this.closed; this.cursor++) {
      const char = this.source[this.cursor];
      if (this.start < 0) {
        if (/\s|,/.test(char)) continue;
        if (char === ']') {
          this.closed = true;
          continue;
        }
        this.start = this.cursor;
        this.primitive = char !== '{';
        if (this.primitive) continue;
        this.depth = 1;
        continue;
      }

      if (this.primitive) {
        if (char !== ',' && char !== ']') continue;
        await this.emit(this.source.slice(this.start, this.cursor).trim());
        this.start = -1;
        this.primitive = false;
        if (char === ']') this.closed = true;
        continue;
      }

      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (char === '\\') this.escaped = true;
        else if (char === '"') this.inString = false;
        continue;
      }
      if (char === '"') this.inString = true;
      else if (char === '{') this.depth++;
      else if (char === '}') {
        this.depth--;
        if (this.depth === 0) {
          await this.emit(this.source.slice(this.start, this.cursor + 1));
          this.start = -1;
        }
      }
    }
  }

  finish() {
    if (!this.closed || this.start >= 0) {
      throw new AiInvalidOutputError('AI trả về danh sách chưa hoàn chỉnh');
    }
  }

  private async emit(raw: string) {
    try {
      await this.onItem(JSON.parse(raw) as unknown);
    } catch (e) {
      if (e instanceof AiUnavailableError) throw e;
      if (e instanceof SyntaxError) {
        throw new AiInvalidOutputError(
          'AI trả về câu hỏi không phải JSON hợp lệ',
        );
      }
      throw e;
    }
  }
}

/**
 * Đọc stream SSE của Gemini. Quá tải giữa chừng thì Gemini chèn lỗi vào thân phản
 * hồi (HTTP vẫn 200), thường là JSON trần không có `data:`; coi như lỗi HTTP cùng mã.
 */
async function readSse(
  body: ReadableStream<Uint8Array>,
  onData: (data: GeminiResponse) => void | Promise<void>,
) {
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines: string[] = [];
  let other = '';
  const flushEvent = async () => {
    if (dataLines.length === 0) return;
    const payload = dataLines.join('\n');
    dataLines = [];
    if (payload === '[DONE]') return;
    const data = JSON.parse(payload) as GeminiResponse;
    if (data.error) throw new GeminiHttpError(data.error.code ?? 503);
    await onData(data);
  };
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.replace(/\r$/, '');
      if (!line) await flushEvent();
      else if (line.startsWith('data:'))
        dataLines.push(line.slice(5).trimStart());
      else other += line;
    }
  }
  buffer += decoder.decode();
  if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).trimStart());
  else other += buffer;
  await flushEvent();
  if (other.includes('"error"'))
    throw new GeminiHttpError(
      Number(/"code":\s*(\d+)/.exec(other)?.[1] ?? 503),
    );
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
      const error = new AiInvalidOutputError('AI không trả về JSON hợp lệ');
      error.usage = usage;
      throw error;
    }
  }

  async streamJson(
    req: AiRequest,
    schema: z.ZodType,
    onItem: (item: unknown) => Promise<void>,
  ): Promise<AiUsageInfo> {
    const jsonSchema: Record<string, unknown> = { ...z.toJSONSchema(schema) };
    delete jsonSchema.$schema;
    const model = req.tier === 'main' ? this.model : this.fastModel;
    const parts: object[] = [];
    if (req.pdfBase64)
      parts.push({
        inlineData: { mimeType: 'application/pdf', data: req.pdfBase64 },
      });
    parts.push({ text: req.prompt });
    let usage: AiUsageInfo = { inputTokens: 0, outputTokens: 0, model };
    let delivered = 0;
    try {
      await this.call(async () => {
        for (let attempt = 0; ; attempt++) {
          const res = await this.post(
            `${model}:streamGenerateContent?alt=sse`,
            {
              systemInstruction: { parts: [{ text: req.system }] },
              contents: [{ role: 'user', parts }],
              generationConfig: {
                maxOutputTokens: req.maxTokens,
                thinkingConfig: {
                  thinkingLevel: thinkingLevelFor(
                    model,
                    req.thinkingLevel,
                    req.tier,
                  ),
                },
                responseMimeType: 'application/json',
                responseJsonSchema: jsonSchema,
              },
            },
            AbortSignal.any([
              AbortSignal.timeout(req.timeoutMs),
              ...(req.signal ? [req.signal] : []),
            ]),
          );
          if (!res.body) throw new AiUnavailableError('AI không trả lời');
          // Hỏi lại thì AI viết lại từ đầu, thường cùng thứ tự ý: bỏ qua số câu đã giao
          let skip = delivered;
          const parser = new JsonArrayItemParser(async (item) => {
            if (skip-- > 0) return;
            delivered++;
            await onItem(item);
          });
          const before = usage;
          try {
            await readSse(res.body, async (data) => {
              const candidate = data.candidates?.[0];
              if (
                data.promptFeedback?.blockReason ||
                BLOCKED.has(candidate?.finishReason ?? '')
              ) {
                throw new AiUnavailableError('AI từ chối trả lời câu này');
              }
              // Ghi token trước khi đọc chữ để lỗi ở bước sau vẫn biết đã tốn bao nhiêu
              if (data.usageMetadata) {
                const now = usageOf(data, model);
                usage = {
                  model,
                  inputTokens: before.inputTokens + now.inputTokens,
                  outputTokens: before.outputTokens + now.outputTokens,
                };
              }
              await parser.push(partsText(data));
            });
            parser.finish();
            return;
          } catch (e) {
            // Lỗi do Gemini báo giữa stream: hỏi lại một lần, như lỗi báo ngay từ đầu
            if (attempt > 0 || !(e instanceof GeminiHttpError)) throw e;
            await sleep(RETRY_DELAY_MS);
          }
        }
      }, req.signal);
      return usage;
    } catch (e) {
      if (e instanceof Error) Object.assign(e, { usage });
      throw e;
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
    const handle = (data: GeminiResponse) => {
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
    try {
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
        await readSse(res.body, handle);
      }, input.signal);
    } catch (error) {
      if (error instanceof Error) Object.assign(error, { usage });
      throw error;
    }
    if (!wrote) {
      const error = new AiUnavailableError('AI không trả lời');
      error.usage = usage;
      throw error;
    }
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
              thinkingLevel: thinkingLevelFor(
                model,
                req.thinkingLevel,
                req.tier,
              ),
            },
            ...format,
          },
        },
        AbortSignal.timeout(req.timeoutMs),
      );
      const data = (await res.json()) as GeminiResponse;
      const usage = usageOf(data, model);
      try {
        return { text: textOf(data), usage };
      } catch (error) {
        if (error instanceof AiUnavailableError) error.usage = usage;
        throw error;
      }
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
