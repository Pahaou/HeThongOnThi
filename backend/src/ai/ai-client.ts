import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

export const AI_CLIENT = Symbol('AI_CLIENT');
// Model mặc định theo tác vụ (ADR-006); đổi bằng ANTHROPIC_MODEL / ANTHROPIC_MODEL_FAST
export const DEFAULT_MODEL = 'claude-sonnet-5-5';
export const DEFAULT_FAST_MODEL = 'claude-haiku-5-5';
// Model nhận tham số `fallbacks` (chuyển model khác khi bị từ chối). Haiku không có:
// gửi lên sẽ bị 400, nên Haiku bị từ chối thì quy về dự phòng như mọi lỗi AI khác.
const SERVER_FALLBACK_MODELS = new Set([
  'claude-sonnet-5-5',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-fable-5-1',
  'claude-fable-5-2',
]);

export function fallbackParams(model: string) {
  return SERVER_FALLBACK_MODELS.has(model)
    ? {
        betas: ['server-side-fallback-2026-07-01'] as Anthropic.AnthropicBeta[],
        fallbacks: 'default' as const,
      }
    : {};
}

/** AI không dùng được lúc này (chưa cấu hình, lỗi mạng, hết giờ, từ chối, sai định dạng). */
export class AiUnavailableError extends Error {}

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
  /** Model đã thật sự trả lời (có thể là model dự phòng phía server) */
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
  /** Tài liệu PDF dạng base64 (chỉ Claude đọc được) */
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
  /** Chat có tra cứu web được không (Claude có, Ollama không) */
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

// Chat có tra web nên cho lâu hơn; chữ vẫn hiện dần trong lúc chờ
export const CHAT_TIMEOUT_MS = 180_000;

@Injectable()
export class AnthropicAiClient implements AiClient {
  private readonly logger = new Logger(AnthropicAiClient.name);
  private readonly client: Anthropic | null;
  readonly available: boolean;
  readonly webSearch = true;
  readonly model: string;
  readonly fastModel: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('ANTHROPIC_API_KEY');
    this.model = config.get<string>('ANTHROPIC_MODEL') || DEFAULT_MODEL;
    this.fastModel =
      config.get<string>('ANTHROPIC_MODEL_FAST') || DEFAULT_FAST_MODEL;
    this.available = !!apiKey;
    // Thử lại 1 lần cho lỗi tạm thời (429/5xx/mạng); thời gian chờ đặt theo từng lời gọi
    this.client = apiKey ? new Anthropic({ apiKey, maxRetries: 1 }) : null;
  }

  async completeJson(req: AiRequest, schema: z.ZodType) {
    // Chỉ lấy JSON schema đã chuyển cho API; tự parse để một phần tử hỏng không làm hỏng cả bộ
    const { type, schema: jsonSchema } = zodOutputFormat(schema);
    const response = await this.send(req, {
      effort: req.tier === 'main' ? 'medium' : 'low',
      format: { type, schema: jsonSchema },
    });
    try {
      return {
        json: JSON.parse(textOf(response)) as unknown,
        usage: usageOf(response),
      };
    } catch (e) {
      if (e instanceof AiUnavailableError) throw e;
      throw new AiInvalidOutputError('AI không trả về JSON hợp lệ');
    }
  }

  async completeText(req: AiRequest) {
    const response = await this.send(req, { effort: 'low' });
    return { text: textOf(response), usage: usageOf(response) };
  }

  async chat(input: ChatInput) {
    const client = this.requireClient();
    const messages: Anthropic.Beta.BetaMessageParam[] = input.messages.map(
      (m) => ({ role: m.role, content: m.content }),
    );
    const usage: AiUsageInfo = {
      inputTokens: 0,
      outputTokens: 0,
      model: this.model,
    };
    // Tra web lâu có thể trả pause_turn: gửi lại để AI viết tiếp, tối đa vài lần
    for (let round = 0; round < 3; round++) {
      const stream = client.beta.messages.stream(
        {
          model: this.model,
          max_tokens: 16000,
          ...fallbackParams(this.model),
          output_config: { effort: 'low' },
          system: input.system,
          tools: [
            { type: 'web_search_20260209', name: 'web_search', max_uses: 3 },
          ],
          messages,
        },
        { timeout: CHAT_TIMEOUT_MS, signal: input.signal },
      );
      stream.on('text', input.onText);
      const final = await this.call(() => stream.finalMessage());
      usage.inputTokens += final.usage.input_tokens;
      usage.outputTokens += final.usage.output_tokens;
      usage.model = final.model;
      if (final.stop_reason === 'refusal') {
        throw new AiUnavailableError('AI từ chối trả lời câu này');
      }
      if (final.stop_reason !== 'pause_turn') return { usage };
      messages.push({ role: 'assistant', content: final.content });
    }
    return { usage };
  }

  private send(req: AiRequest, outputConfig: Anthropic.Beta.BetaOutputConfig) {
    const client = this.requireClient();
    const model = req.tier === 'main' ? this.model : this.fastModel;
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (req.pdfBase64) {
      content.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: req.pdfBase64,
        },
      });
    }
    content.push({ type: 'text', text: req.prompt });
    return this.call(() =>
      client.beta.messages.create(
        {
          model,
          max_tokens: req.maxTokens,
          ...fallbackParams(model),
          output_config: outputConfig,
          system: req.system,
          messages: [{ role: 'user', content }],
        },
        { timeout: req.timeoutMs },
      ),
    );
  }

  private requireClient(): Anthropic {
    if (!this.client) throw new AiUnavailableError(AI_DISABLED_MESSAGE);
    return this.client;
  }

  /** Gom mọi lỗi API/mạng/hết giờ thành AiUnavailableError để phía nghiệp vụ dùng dự phòng. */
  private async call<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Anthropic.RateLimitError) {
        throw new AiUnavailableError('AI đang quá tải, thử lại sau');
      }
      if (e instanceof Anthropic.APIUserAbortError) throw e;
      if (e instanceof Anthropic.APIConnectionTimeoutError) {
        throw new AiUnavailableError('AI phản hồi quá lâu');
      }
      if (e instanceof Anthropic.APIError) {
        this.logger.warn(`Claude API lỗi ${e.status}: ${e.message}`);
        throw new AiUnavailableError('AI tạm thời không phản hồi');
      }
      throw e;
    }
  }
}

function usageOf(response: {
  model: string;
  usage: { input_tokens: number; output_tokens: number };
}): AiUsageInfo {
  return {
    inputTokens: response.usage.input_tokens,
    outputTokens: response.usage.output_tokens,
    model: response.model,
  };
}

/** Ghép các khối text; bị từ chối, hết token hoặc rỗng thì coi như AI không dùng được. */
function textOf(response: {
  stop_reason: string | null;
  content: { type: string }[];
}): string {
  if (response.stop_reason === 'refusal')
    throw new AiUnavailableError('AI từ chối trả lời');
  if (response.stop_reason === 'max_tokens')
    throw new AiInvalidOutputError('AI trả lời quá dài, bị cắt giữa chừng');
  const text = response.content
    .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim();
  if (!text) throw new AiUnavailableError('AI không trả lời');
  return text;
}
