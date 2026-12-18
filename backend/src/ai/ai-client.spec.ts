import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  AI_DISABLED_MESSAGE,
  AiInvalidOutputError,
  type AiRequest,
  AiUnavailableError,
  DEFAULT_FAST_MODEL,
  DEFAULT_MODEL,
  GeminiAiClient,
} from './ai-client';
import {
  GeneratedQuestion,
  GenerateInput,
  streamGeneratedQuestions,
} from './ai-tasks';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const KEY = 'khoa-bi-mat';

const config = (env: Record<string, string>) =>
  ({ get: (key: string) => env[key] }) as unknown as ConfigService;
const client = () => new GeminiAiClient(config({ GEMINI_API_KEY: KEY }));

/** Gom các câu được giao dần để so với kết quả mong đợi */
async function collect(ai: GeminiAiClient, input: GenerateInput) {
  const items: GeneratedQuestion[] = [];
  const res = await streamGeneratedQuestions(ai, input, (q) => {
    items.push(q);
    return Promise.resolve();
  });
  return { items, ...res };
}

// Thay mạng bằng fetch giả; mọi thứ còn lại chạy thật
const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
const realFetch = global.fetch;
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

const json = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status });
const reply = (text: string, finishReason = 'STOP') => ({
  candidates: [{ content: { parts: [{ text }] }, finishReason }],
  usageMetadata: {
    promptTokenCount: 10,
    candidatesTokenCount: 5,
    thoughtsTokenCount: 3,
  },
  modelVersion: 'gemini-3.8-flash-001',
});
interface SentBody {
  systemInstruction: unknown;
  contents: { role: string; parts: unknown[] }[];
  generationConfig: Record<string, unknown>;
}
/** Lời gọi fetch thứ i: url, header và body đã parse */
const sent = (i = 0) => {
  const [url, init] = fetchMock.mock.calls[i];
  return {
    url,
    method: init.method,
    headers: init.headers as Record<string, string>,
    body: JSON.parse(init.body as string) as SentBody,
  };
};
/** fetch treo tới khi signal bị hủy, rồi ném đúng lý do hủy (như fetch thật) */
const hang = (_url: string, init: RequestInit) =>
  new Promise<Response>((_, reject) =>
    init.signal!.addEventListener('abort', () =>
      reject(init.signal!.reason as Error),
    ),
  );
const req = (over: Partial<AiRequest> = {}): AiRequest => ({
  task: 'TEST',
  tier: 'fast',
  system: 'Bạn là trợ lý.',
  prompt: 'Câu hỏi bí mật của học viên',
  maxTokens: 500,
  timeoutMs: 5000,
  ...over,
});
async function expectAiError(
  p: Promise<unknown>,
  type: typeof AiUnavailableError,
  message: string,
) {
  const e = await p.then(
    () => undefined,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(type);
  expect((e as Error).message).toBe(message);
}

describe('GeminiAiClient: cấu hình', () => {
  it('mặc định gemini-3.8-flash cho tác vụ nặng, gemini-3.5-flash-lite cho tác vụ ngắn; thiếu key thì tắt, không tra web', () => {
    const ai = new GeminiAiClient(config({}));
    expect(DEFAULT_MODEL).toBe('gemini-3.8-flash');
    expect(DEFAULT_FAST_MODEL).toBe('gemini-3.5-flash-lite');
    expect(ai.model).toBe(DEFAULT_MODEL);
    expect(ai.fastModel).toBe(DEFAULT_FAST_MODEL);
    expect(ai.available).toBe(false);
    expect(ai.webSearch).toBe(false);
  });

  it('đọc GEMINI_MODEL và GEMINI_MODEL_FAST; chuỗi rỗng dùng mặc định; có key thì bật', () => {
    const ai = new GeminiAiClient(
      config({
        GEMINI_API_KEY: KEY,
        GEMINI_MODEL: 'gemini-x-pro',
        GEMINI_MODEL_FAST: '',
      }),
    );
    expect(ai.model).toBe('gemini-x-pro');
    expect(ai.fastModel).toBe(DEFAULT_FAST_MODEL);
    expect(ai.available).toBe(true);
  });

  it('thiếu GEMINI_API_KEY: mọi lời gọi ném AI_DISABLED_MESSAGE và không gọi mạng', async () => {
    const ai = new GeminiAiClient(config({}));
    await expectAiError(
      ai.completeText(req()),
      AiUnavailableError,
      AI_DISABLED_MESSAGE,
    );
    await expectAiError(
      ai.completeJson(req(), z.object({ a: z.string() })),
      AiUnavailableError,
      AI_DISABLED_MESSAGE,
    );
    await expectAiError(
      ai.chat({
        messages: [{ role: 'user', content: 'chào' }],
        system: 's',
        onText: jest.fn(),
        signal: new AbortController().signal,
      }),
      AiUnavailableError,
      AI_DISABLED_MESSAGE,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('GeminiAiClient: body gửi đi', () => {
  it('completeText tác vụ ngắn: model nhanh, header x-goog-api-key, systemInstruction, MINIMAL, maxOutputTokens', async () => {
    fetchMock.mockResolvedValue(json(reply('ok')));
    await client().completeText(req());
    const { url, method, headers, body } = sent();
    expect(url).toBe(`${API}/${DEFAULT_FAST_MODEL}:generateContent`);
    expect(method).toBe('POST');
    expect(headers['x-goog-api-key']).toBe(KEY);
    expect(body).toEqual({
      systemInstruction: { parts: [{ text: 'Bạn là trợ lý.' }] },
      contents: [
        { role: 'user', parts: [{ text: 'Câu hỏi bí mật của học viên' }] },
      ],
      generationConfig: {
        maxOutputTokens: 500,
        thinkingConfig: { thinkingLevel: 'MINIMAL' },
      },
    });
  });

  it('completeJson tác vụ nặng: model chính, LOW, responseMimeType JSON, responseJsonSchema không có $schema', async () => {
    const schema = z.object({ items: z.array(z.string()) });
    fetchMock.mockResolvedValue(json(reply('{"items":[]}')));
    await client().completeJson(req({ tier: 'main' }), schema);
    const { url, body } = sent();
    expect(url).toBe(`${API}/${DEFAULT_MODEL}:generateContent`);
    const { $schema: _, ...expected } = z.toJSONSchema(schema);
    expect(body.generationConfig).toEqual({
      maxOutputTokens: 500,
      thinkingConfig: { thinkingLevel: 'LOW' },
      responseMimeType: 'application/json',
      responseJsonSchema: expected,
    });
    expect(body.generationConfig.responseJsonSchema).not.toHaveProperty(
      '$schema',
    );
  });

  it('PDF gửi bằng inlineData application/pdf, đặt trước phần text', async () => {
    fetchMock.mockResolvedValue(json(reply('ok')));
    await client().completeText(req({ pdfBase64: 'UEZE' }));
    expect(sent().body.contents[0].parts).toEqual([
      { inlineData: { mimeType: 'application/pdf', data: 'UEZE' } },
      { text: 'Câu hỏi bí mật của học viên' },
    ]);
  });
});

describe('GeminiAiClient: đọc phản hồi', () => {
  it('completeText ghép các part, bỏ khoảng trắng thừa; usage = prompt, candidates + thoughts, model = model đã cấu hình dù modelVersion khác', async () => {
    fetchMock.mockResolvedValue(
      json({
        ...reply(''),
        candidates: [
          {
            content: { parts: [{ text: '  Vì A ' }, { text: 'đúng.  ' }] },
            finishReason: 'STOP',
          },
        ],
      }),
    );
    const out = await client().completeText(req());
    expect(out).toEqual({
      text: 'Vì A đúng.',
      usage: {
        inputTokens: 10,
        outputTokens: 8,
        model: DEFAULT_FAST_MODEL,
      },
    });
  });

  it('completeText bỏ part thought: true, chỉ ghép text (không lấy thoughtSignature)', async () => {
    fetchMock.mockResolvedValue(
      json({
        ...reply(''),
        candidates: [
          {
            content: {
              parts: [
                { text: 'Đang nghĩ...', thought: true },
                { text: 'Kết quả', thoughtSignature: 'c2ln' },
              ],
            },
            finishReason: 'STOP',
          },
        ],
      }),
    );
    const out = await client().completeText(req());
    expect(out.text).toBe('Kết quả');
  });

  it('usage: thiếu thoughtsTokenCount tính 0, thiếu modelVersion thì ghi model đã gọi', async () => {
    fetchMock.mockResolvedValue(
      json({
        candidates: [
          { content: { parts: [{ text: 'ok' }] }, finishReason: 'STOP' },
        ],
        usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2 },
      }),
    );
    const out = await client().completeText(req());
    expect(out.usage).toEqual({
      inputTokens: 7,
      outputTokens: 2,
      model: DEFAULT_FAST_MODEL,
    });
  });

  it('completeJson trả JSON đã parse kèm usage', async () => {
    fetchMock.mockResolvedValue(json(reply('{"a":1}')));
    const out = await client().completeJson(req(), z.object({ a: z.number() }));
    expect(out.json).toEqual({ a: 1 });
    expect(out.usage.inputTokens).toBe(10);
  });

  it('completeJson: JSON hỏng thành AiInvalidOutputError', async () => {
    fetchMock.mockResolvedValue(json(reply('{"items": [')));
    await expectAiError(
      client().completeJson(req(), z.object({})),
      AiInvalidOutputError,
      'AI không trả về JSON hợp lệ',
    );
  });

  it('sinh câu qua Gemini: loại phần tử sai enum / thiếu trường, giữ phần tử đúng', async () => {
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
    fetchMock.mockResolvedValue(
      new Response(
        `data: ${JSON.stringify(reply(JSON.stringify({ items: [good, { type: 'ESSAY' }] })))}\n\n`,
      ),
    );
    const out = await collect(client(), {
      topicName: 'HTTP',
      difficulty: 'EASY',
      count: 2,
      text: 'x',
    });
    expect(out.items).toEqual([good]);
    expect(out.rejected).toBe(1);
    expect(sent().url).toBe(
      `${API}/${DEFAULT_MODEL}:streamGenerateContent?alt=sse`,
    );
  });
});

describe('GeminiAiClient: ánh xạ lỗi', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => warn.mockRestore());

  it('HTTP 429 hai lần: thử lại 1 lần rồi báo quá tải', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(json({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429)),
    );
    await expectAiError(
      client().completeText(req()),
      AiUnavailableError,
      'AI đang quá tải, thử lại sau',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('HTTP 429 rồi thành công: lần thử lại trả kết quả', async () => {
    fetchMock
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json(reply('ok')));
    const out = await client().completeText(req());
    expect(out.text).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('HTTP 5xx hai lần: thử lại 1 lần, log warn không lộ key hay prompt, báo tạm thời không phản hồi', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(json({ error: { message: 'internal' } }, 503)),
    );
    await expectAiError(
      client().completeText(req()),
      AiUnavailableError,
      'AI tạm thời không phản hồi',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalled();
    const logged = warn.mock.calls.flat().join(' ');
    expect(logged).toContain('503');
    expect(logged).not.toContain(KEY);
    expect(logged).not.toContain('Câu hỏi bí mật');
    expect(logged).not.toContain('internal');
  });

  it('log warn chỉ có mã HTTP / tên lỗi, không có nội dung body hay thông điệp SyntaxError', async () => {
    fetchMock.mockResolvedValue(
      json({ error: { message: 'echo-noi-dung-prompt' } }, 400),
    );
    await expect(client().completeText(req())).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
    const logged400 = warn.mock.calls.flat().join(' ');
    expect(logged400).toContain('400');
    expect(logged400).not.toContain('echo-noi-dung-prompt');

    warn.mockClear();
    fetchMock.mockResolvedValue(
      new Response('data: {noi-dung-hong-bi-mat\n\n'),
    );
    await expect(
      client().chat({
        messages: [{ role: 'user', content: 'Hỏi' }],
        system: 's',
        onText: () => undefined,
        signal: new AbortController().signal,
      }),
    ).rejects.toBeInstanceOf(AiUnavailableError);
    const loggedSyntax = warn.mock.calls.flat().join(' ');
    expect(loggedSyntax).toContain('SyntaxError');
    expect(loggedSyntax).not.toContain('noi-dung-hong-bi-mat');
  });

  it('HTTP 400: không thử lại, báo tạm thời không phản hồi', async () => {
    fetchMock.mockResolvedValue(json({ error: { message: 'bad' } }, 400));
    await expectAiError(
      client().completeText(req()),
      AiUnavailableError,
      'AI tạm thời không phản hồi',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('lỗi mạng hai lần: thử lại 1 lần rồi báo tạm thời không phản hồi', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expectAiError(
      client().completeText(req()),
      AiUnavailableError,
      'AI tạm thời không phản hồi',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalled();
  });

  it('hết giờ (timeoutMs): báo phản hồi quá lâu, không thử lại', async () => {
    fetchMock.mockImplementation(hang);
    await expectAiError(
      client().completeText(req({ timeoutMs: 20 })),
      AiUnavailableError,
      'AI phản hồi quá lâu',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('promptFeedback.blockReason: AI từ chối trả lời', async () => {
    fetchMock.mockResolvedValue(
      json({ promptFeedback: { blockReason: 'SAFETY' } }),
    );
    await expectAiError(
      client().completeText(req()),
      AiUnavailableError,
      'AI từ chối trả lời',
    );
  });

  it.each(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'])(
    'finishReason %s: AI từ chối trả lời',
    async (reason) => {
      fetchMock.mockResolvedValue(json(reply('một phần', reason)));
      await expectAiError(
        client().completeText(req()),
        AiUnavailableError,
        'AI từ chối trả lời',
      );
    },
  );

  it('finishReason MAX_TOKENS: AiInvalidOutputError bị cắt giữa chừng', async () => {
    fetchMock.mockResolvedValue(json(reply('{"items": [', 'MAX_TOKENS')));
    await expectAiError(
      client().completeJson(req(), z.object({})),
      AiInvalidOutputError,
      'AI trả lời quá dài, bị cắt giữa chừng',
    );
  });

  it('text rỗng: AI không trả lời', async () => {
    fetchMock.mockResolvedValue(json(reply('   ')));
    await expectAiError(
      client().completeText(req()),
      AiUnavailableError,
      'AI không trả lời',
    );
  });
});

describe('GeminiAiClient: chat stream SSE', () => {
  const enc = new TextEncoder();
  const event = (body: object) => `data: ${JSON.stringify(body)}\r\n\r\n`;
  const delta = (text: string) => ({
    candidates: [{ content: { role: 'model', parts: [{ text }] } }],
  });
  /** Response stream; chunk là string hoặc byte (để cắt giữa ký tự UTF-8) */
  const sse = (chunks: (string | Uint8Array)[]) =>
    new Response(
      new ReadableStream({
        start(c) {
          for (const x of chunks)
            c.enqueue(typeof x === 'string' ? enc.encode(x) : x);
          c.close();
        },
      }),
    );

  it('gửi từng object của mảng JSON khi parse xong và kèm PDF nếu có', async () => {
    const item = { content: 'Q1' };
    const one = JSON.stringify(item);
    const text = `{"items":[${one},{"content":"Q2"}]}`;
    const split = text.indexOf('},') + 1;
    const usage = { promptTokenCount: 12, candidatesTokenCount: 8 };
    fetchMock.mockResolvedValue(
      sse([
        event({
          candidates: [
            { content: { parts: [{ text: text.slice(0, split) }] } },
          ],
        }),
        event({
          candidates: [{ content: { parts: [{ text: text.slice(split) }] } }],
          usageMetadata: usage,
        }),
      ]),
    );
    const seen: unknown[] = [];
    const result = await client().streamJson(
      req({ tier: 'main', pdfBase64: 'cGRm', thinkingLevel: 'MINIMAL' }),
      z.object({ items: z.array(z.unknown()) }),
      (value) => {
        seen.push(value);
        return Promise.resolve();
      },
    );
    expect(seen).toEqual([item, { content: 'Q2' }]);
    expect(result).toMatchObject({ inputTokens: 12, outputTokens: 8 });
    expect(sent().url).toContain(':streamGenerateContent?alt=sse');
    expect(sent().body.contents[0].parts[0]).toMatchObject({
      inlineData: { mimeType: 'application/pdf', data: 'cGRm' },
    });
    // gemini-3.8-flash không nhận MINIMAL nên gửi mức thấp nhất nó nhận
    expect(sent().body.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: 'LOW',
    });
  });
  it('một câu hỏng không làm hỏng cả lượt: vẫn giao hết để phía gọi kiểm từng câu', async () => {
    fetchMock.mockResolvedValue(
      sse([
        event({
          candidates: [
            {
              content: {
                parts: [{ text: '{"items":[{"content":1},{"content":"Q2"}]}' }],
              },
            },
          ],
        }),
      ]),
    );
    const seen: unknown[] = [];
    await client().streamJson(
      req(),
      z.object({ items: z.array(z.object({ content: z.string() })) }),
      (v) => {
        seen.push(v);
        return Promise.resolve();
      },
    );
    expect(seen).toEqual([{ content: 1 }, { content: 'Q2' }]);
  });

  it('bị cắt giữa chừng: câu đã xong vẫn được giao, lỗi kèm số token đã tốn', async () => {
    fetchMock.mockResolvedValue(
      sse([
        event({
          candidates: [
            {
              content: {
                parts: [{ text: '{"items":[{"content":"Q1 ]}"},{"cont' }],
              },
              finishReason: 'MAX_TOKENS',
            },
          ],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8 },
        }),
      ]),
    );
    const seen: unknown[] = [];
    const error = await client()
      .streamJson(req(), z.object({ items: z.array(z.unknown()) }), (v) => {
        seen.push(v);
        return Promise.resolve();
      })
      .catch((e: unknown) => e);
    expect(seen).toEqual([{ content: 'Q1 ]}' }]);
    expect(error).toBeInstanceOf(AiInvalidOutputError);
    expect(error).toMatchObject({
      usage: { inputTokens: 12, outputTokens: 8 },
    });
  });

  // Dạng thật đo được ngày 16/12/2026: HTTP 200, đang stream thì chèn JSON trần
  const midStreamError =
    '{\n  "error": {\n    "code": 503,\n    "message": "high demand",\n    "status": "UNAVAILABLE"\n  }\n}';

  it('Gemini quá tải giữa stream: hỏi lại một lần, giữ câu đã xong, không giao lại phần đã giao, cộng token cả hai lượt', async () => {
    const q = (content: string) => ({
      type: 'TRUE_FALSE' as const,
      content,
      options: [
        { content: 'Đúng', isCorrect: true },
        { content: 'Sai', isCorrect: false },
      ],
      explanation: '',
      sourceExcerpt: '',
    });
    const part = (text: string) =>
      event({
        ...delta(text),
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
      });
    fetchMock
      .mockResolvedValueOnce(
        sse([
          part(`{"items":[${JSON.stringify(q('Q1'))},{"ty`),
          midStreamError,
        ]),
      )
      .mockResolvedValueOnce(
        sse([part(JSON.stringify({ items: [q('Q1 viết lại'), q('Q2')] }))]),
      );
    const out = await collect(client(), {
      topicName: 'HTTP',
      difficulty: 'EASY',
      count: 2,
      text: 'x',
    });
    expect(out.items.map((i) => i.content)).toEqual(['Q1', 'Q2']);
    expect(out.usage).toMatchObject({ inputTokens: 20, outputTokens: 10 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('người dùng hủy: ngắt lời gọi Gemini, không thử lại, ném đúng lý do hủy kèm token', async () => {
    const abort = new AbortController();
    const reason = new Error('Người dùng đã hủy');
    fetchMock.mockImplementation((_url, init) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(
                enc.encode(
                  event({
                    ...delta('{"items":[{"content":"Q1"},'),
                    usageMetadata: {
                      promptTokenCount: 10,
                      candidatesTokenCount: 5,
                    },
                  }),
                ),
              );
              init.signal!.addEventListener('abort', () =>
                c.error(init.signal!.reason),
              );
            },
          }),
        ),
      ),
    );
    const run = client().streamJson(
      req({ signal: abort.signal }),
      z.object({ items: z.array(z.unknown()) }),
      () => {
        abort.abort(reason);
        return Promise.resolve();
      },
    );
    await expect(run).rejects.toBe(reason);
    expect(reason).toMatchObject({
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('chat: Gemini báo lỗi giữa stream thì ném lỗi, không coi là trả lời xong', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchMock.mockResolvedValue(sse([event(delta('Chào')), midStreamError]));
    const { texts, input } = chatInput();
    await expect(client().chat(input)).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
    expect(texts).toEqual(['Chào']);
    warn.mockRestore();
  });

  const chatInput = (signal = new AbortController().signal) => {
    const texts: string[] = [];
    return {
      texts,
      input: {
        messages: [
          { role: 'user' as const, content: 'Hỏi 1' },
          { role: 'assistant' as const, content: 'Đáp 1' },
          { role: 'user' as const, content: 'Hỏi 2' },
        ],
        system: 'Hệ thống chat',
        onText: (d: string): void => {
          texts.push(d);
        },
        signal,
      },
    };
  };

  it('gửi streamGenerateContent?alt=sse với model chính, role assistant thành model, systemInstruction', async () => {
    fetchMock.mockResolvedValue(sse([event(delta('Chào'))]));
    await client().chat(chatInput().input);
    const { url, headers, body } = sent();
    expect(url).toBe(`${API}/${DEFAULT_MODEL}:streamGenerateContent?alt=sse`);
    expect(headers['x-goog-api-key']).toBe(KEY);
    expect(body.systemInstruction).toEqual({
      parts: [{ text: 'Hệ thống chat' }],
    });
    expect(body.contents).toEqual([
      { role: 'user', parts: [{ text: 'Hỏi 1' }] },
      { role: 'model', parts: [{ text: 'Đáp 1' }] },
      { role: 'user', parts: [{ text: 'Hỏi 2' }] },
    ]);
  });

  it('nhiều delta, sự kiện bị cắt giữa hai chunk (cả giữa ký tự UTF-8): onText đúng thứ tự; usage từ sự kiện cuối', async () => {
    const second = enc.encode(event(delta('Tiếng Việt ộ')));
    // Cắt ngay sau byte đầu của "ế" (ký tự 3 byte trong UTF-8)
    const cut = second.indexOf(0xe1) + 1;
    const last = {
      ...delta('!'),
      usageMetadata: {
        promptTokenCount: 30,
        candidatesTokenCount: 12,
        thoughtsTokenCount: 4,
      },
      modelVersion: 'gemini-3.8-flash-002',
    };
    const lastEvent = event(last);
    fetchMock.mockResolvedValue(
      sse([
        ': chú thích\n' +
          event({
            ...delta('Xin '),
            usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 1 },
          }),
        second.slice(0, cut),
        second.slice(cut),
        lastEvent.slice(0, 15),
        lastEvent.slice(15),
      ]),
    );
    const { texts, input } = chatInput();
    const out = await client().chat(input);
    expect(texts).toEqual(['Xin ', 'Tiếng Việt ộ', '!']);
    expect(out.usage).toEqual({
      inputTokens: 30,
      outputTokens: 16,
      model: DEFAULT_MODEL,
    });
  });

  it('khung CRLF bị cắt giữa CR và LF ở hai chunk vẫn tách đúng sự kiện', async () => {
    const a = event(delta('Một '));
    const b = event(delta('hai'));
    // a kết thúc bằng CR LF CR LF: cắt ngay sau CR đầu tiên
    const cut = a.length - 3;
    fetchMock.mockResolvedValue(sse([a.slice(0, cut), a.slice(cut) + b]));
    const { texts, input } = chatInput();
    await client().chat(input);
    expect(texts).toEqual(['Một ', 'hai']);
  });

  it('usage cộng dồn sẵn ở mỗi sự kiện: lấy sự kiện cuối, không cộng lại', async () => {
    const withUsage = (text: string, out: number) => ({
      ...delta(text),
      usageMetadata: { promptTokenCount: 20, candidatesTokenCount: out },
      modelVersion: 'gemini-3.8-flash',
    });
    fetchMock.mockResolvedValue(
      sse([event(withUsage('a', 2)), event(withUsage('b', 14))]),
    );
    const out = await client().chat(chatInput().input);
    expect(out.usage).toEqual({
      inputTokens: 20,
      outputTokens: 14,
      model: DEFAULT_MODEL,
    });
  });

  it('bỏ part thought: true và part text rỗng kèm thoughtSignature ở sự kiện cuối', async () => {
    fetchMock.mockResolvedValue(
      sse([
        event({
          candidates: [
            { content: { parts: [{ text: 'suy nghĩ', thought: true }] } },
          ],
        }),
        event(delta('Trả lời')),
        event({
          candidates: [
            {
              content: { parts: [{ text: '', thoughtSignature: 'c2ln' }] },
              finishReason: 'STOP',
            },
          ],
        }),
      ]),
    );
    const { texts, input } = chatInput();
    await client().chat(input);
    expect(texts).toEqual(['Trả lời']);
  });

  it('sự kiện cuối không có dòng trống kết thúc vẫn được đọc', async () => {
    fetchMock.mockResolvedValue(
      sse([`data: ${JSON.stringify(delta('cuối'))}`]),
    );
    const { texts, input } = chatInput();
    await client().chat(input);
    expect(texts).toEqual(['cuối']);
  });

  it('không ra chữ nào: AI không trả lời', async () => {
    fetchMock.mockResolvedValue(sse([event({ candidates: [] })]));
    await expectAiError(
      client().chat(chatInput().input),
      AiUnavailableError,
      'AI không trả lời',
    );
  });

  it('finishReason chặn trong stream: AI từ chối trả lời câu này', async () => {
    fetchMock.mockResolvedValue(
      sse([
        event({
          candidates: [
            { content: { parts: [{ text: 'a' }] }, finishReason: 'SAFETY' },
          ],
        }),
      ]),
    );
    await expectAiError(
      client().chat(chatInput().input),
      AiUnavailableError,
      'AI từ chối trả lời câu này',
    );
  });

  it('promptFeedback.blockReason trong stream: AI từ chối trả lời câu này', async () => {
    fetchMock.mockResolvedValue(
      sse([event({ promptFeedback: { blockReason: 'OTHER' } })]),
    );
    await expectAiError(
      client().chat(chatInput().input),
      AiUnavailableError,
      'AI từ chối trả lời câu này',
    );
  });

  it('HTTP 429 khi chat: báo quá tải (ánh xạ lỗi dùng chung)', async () => {
    fetchMock.mockImplementation(() => Promise.resolve(json({}, 429)));
    await expectAiError(
      client().chat(chatInput().input),
      AiUnavailableError,
      'AI đang quá tải, thử lại sau',
    );
  });

  it('người dùng hủy trước khi có phản hồi: ném nguyên lỗi hủy, không thử lại', async () => {
    fetchMock.mockImplementation(hang);
    const ctrl = new AbortController();
    const p = client().chat(chatInput(ctrl.signal).input);
    ctrl.abort();
    const e = await p.catch((err: unknown) => err);
    expect(e).not.toBeInstanceOf(AiUnavailableError);
    expect((e as Error).name).toBe('AbortError');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('người dùng hủy giữa lúc đang stream: ném nguyên lỗi hủy, chữ đã ra vẫn giữ', async () => {
    const ctrl = new AbortController();
    fetchMock.mockImplementation((_url, init) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(enc.encode(event(delta('Đang viết'))));
              // Như fetch thật: hủy làm body stream lỗi với lý do hủy
              init.signal!.addEventListener('abort', () =>
                c.error(init.signal!.reason),
              );
            },
          }),
        ),
      ),
    );
    const { texts, input } = chatInput(ctrl.signal);
    input.onText = (d) => {
      texts.push(d);
      ctrl.abort();
    };
    const e = await client()
      .chat(input)
      .catch((err: unknown) => err);
    expect(texts).toEqual(['Đang viết']);
    expect(e).not.toBeInstanceOf(AiUnavailableError);
    expect((e as Error).name).toBe('AbortError');
  });
});
