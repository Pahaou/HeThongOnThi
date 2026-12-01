import { ConfigService } from '@nestjs/config';
import {
  AiInvalidOutputError,
  AiUnavailableError,
  AnthropicAiClient,
  DEFAULT_FAST_MODEL,
  DEFAULT_MODEL,
  fallbackParams,
} from './ai-client';
import { explain, generateQuestions } from './ai-tasks';

const config = (env: Record<string, string>) =>
  ({ get: (key: string) => env[key] }) as unknown as ConfigService;

describe('AnthropicAiClient: chọn model', () => {
  it('mặc định Sonnet cho tác vụ nặng, Haiku cho tác vụ ngắn', () => {
    const ai = new AnthropicAiClient(config({}));
    expect(ai.model).toBe(DEFAULT_MODEL);
    expect(ai.fastModel).toBe(DEFAULT_FAST_MODEL);
    expect(ai.available).toBe(false);
  });

  it('đọc ANTHROPIC_MODEL và ANTHROPIC_MODEL_FAST; chuỗi rỗng dùng mặc định', () => {
    const ai = new AnthropicAiClient(
      config({
        ANTHROPIC_API_KEY: 'k',
        ANTHROPIC_MODEL: 'claude-opus-5-5',
        ANTHROPIC_MODEL_FAST: '',
      }),
    );
    expect(ai.model).toBe('claude-opus-5-5');
    expect(ai.fastModel).toBe(DEFAULT_FAST_MODEL);
    expect(ai.available).toBe(true);
  });

  it('chỉ gửi fallbacks cho model hỗ trợ (Haiku gửi lên sẽ bị 400)', () => {
    expect(fallbackParams('claude-sonnet-5-5')).toEqual({
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    expect(fallbackParams('claude-haiku-5-5')).toEqual({});
    expect(fallbackParams('claude-opus-4-8')).toEqual({});
  });
});

describe('AnthropicAiClient + askList: đầu ra hỏng', () => {
  const ai = new AnthropicAiClient(config({ ANTHROPIC_API_KEY: 'k' }));
  const create = jest.fn();
  // Thay lời gọi mạng bằng hàm giả; mọi thứ còn lại chạy thật
  Reflect.set(Reflect.get(ai, 'client') as object, 'beta', {
    messages: { create },
  });
  const message = (text: string, stop_reason = 'end_turn') => ({
    model: 'claude-sonnet-5-5',
    stop_reason,
    content: [{ type: 'text', text }],
    usage: { input_tokens: 10, output_tokens: 5 },
  });
  const input = {
    topicName: 'HTTP',
    difficulty: 'EASY',
    count: 2,
    text: 'x',
  } as const;

  beforeEach(() => create.mockReset());

  it('gửi JSON schema qua output_config và dùng model chính', async () => {
    create.mockResolvedValue(message('{"items":[]}'));
    const out = await generateQuestions(ai, input);
    expect(out).toMatchObject({ items: [], rejected: 0 });
    const [params] = create.mock.calls[0] as [
      { model: string; output_config: { format: { type: string } } },
    ];
    expect(params.model).toBe(DEFAULT_MODEL);
    expect(params.output_config.format.type).toBe('json_schema');
  });

  it('loại phần tử sai enum / thiếu trường, giữ phần tử đúng', async () => {
    const good = {
      type: 'TRUE_FALSE',
      content: 'HTTP không trạng thái?',
      options: [
        { content: 'Đúng', isCorrect: true },
        { content: 'Sai', isCorrect: false },
      ],
      explanation: '',
      sourceExcerpt: 'HTTP không lưu trạng thái.',
    };
    create.mockResolvedValue(
      message(JSON.stringify({ items: [good, { type: 'ESSAY' }] })),
    );
    const out = await generateQuestions(ai, input);
    expect(out.items).toEqual([good]);
    expect(out.rejected).toBe(1);
  });

  it('JSON lỗi, bị cắt do hết token, hoặc bị từ chối đều là lỗi có kiểu', async () => {
    create.mockResolvedValueOnce(message('{"items": ['));
    await expect(generateQuestions(ai, input)).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
    create.mockResolvedValueOnce(message('{"items": []}', 'max_tokens'));
    await expect(generateQuestions(ai, input)).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
    create.mockResolvedValueOnce(message('', 'refusal'));
    await expect(generateQuestions(ai, input)).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
  });

  it('giải thích dùng model nhanh, không gửi fallbacks cho Haiku', async () => {
    create.mockResolvedValue(message('Vì A đúng.'));
    const out = await explain(ai, {
      question: 'q',
      options: [{ content: 'A', isCorrect: true }],
      teacherExplanation: '',
    });
    expect(out.text).toBe('Vì A đúng.');
    const [params] = create.mock.calls[0] as [Record<string, unknown>];
    expect(params.model).toBe(DEFAULT_FAST_MODEL);
    expect(params).not.toHaveProperty('fallbacks');
  });
});
