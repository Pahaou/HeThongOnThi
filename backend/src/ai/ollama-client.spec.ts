import { ConfigService } from '@nestjs/config';
import { AiInvalidOutputError, AiUnavailableError } from './ai-client';
import {
  advise,
  draftLesson,
  explain,
  GeneratedQuestion,
  GenerateInput,
  streamGeneratedQuestions,
} from './ai-tasks';
import { CHAT_BUDGET_CHARS, fitHistory, OllamaAiClient } from './ollama-client';

const config = (env: Record<string, string>) =>
  ({ get: (k: string) => env[k] }) as unknown as ConfigService;

/** Gom các câu được giao dần để so với kết quả mong đợi */
async function collect(ai: OllamaAiClient, input: GenerateInput) {
  const items: GeneratedQuestion[] = [];
  const res = await streamGeneratedQuestions(ai, input, (q) => {
    items.push(q);
    return Promise.resolve();
  });
  return { items, ...res };
}

function reply(content: string, extra: object = {}) {
  return new Response(
    JSON.stringify({
      model: 'qwen2.5:3b',
      message: { role: 'assistant', content },
      done_reason: 'stop',
      prompt_eval_count: 120,
      eval_count: 45,
      ...extra,
    }),
    { status: 200 },
  );
}

describe('OllamaAiClient', () => {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
  const client = new OllamaAiClient(
    config({ OLLAMA_URL: 'http://ollama:11434/', OLLAMA_MODEL: 'qwen2.5:3b' }),
  );

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as typeof fetch;
  });

  it('báo model đang dùng và luôn sẵn sàng (lỗi kết nối xử lý khi gọi)', () => {
    expect(client.available).toBe(true);
    expect(client.model).toBe('qwen2.5:3b');
  });

  it('sinh câu hỏi: gửi JSON schema, đọc kết quả và số token', async () => {
    const questions = [
      {
        type: 'TRUE_FALSE',
        content: 'HTTP là giao thức không trạng thái?',
        options: [
          { content: 'Đúng', isCorrect: true },
          { content: 'Sai', isCorrect: false },
        ],
        explanation: 'Mỗi request độc lập.',
        sourceExcerpt: 'HTTP không lưu trạng thái giữa các request.',
      },
    ];
    fetchMock.mockResolvedValue(reply(JSON.stringify({ items: questions })));

    const out = await collect(client, {
      topicName: 'HTTP',
      difficulty: 'EASY',
      count: 1,
      text: 'HTTP không lưu trạng thái giữa các request.',
    });

    expect(out.items).toEqual(questions);
    expect(out.rejected).toBe(0);
    expect(out.usage).toEqual({
      inputTokens: 120,
      outputTokens: 45,
      model: 'qwen2.5:3b',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://ollama:11434/api/chat');
    const body = JSON.parse(init.body as string) as {
      model: string;
      stream: boolean;
      think: boolean;
      options: { num_predict: number };
      format: { properties: { items: unknown } };
      messages: { role: string; content: string }[];
    };
    expect(body.model).toBe('qwen2.5:3b');
    expect(body.stream).toBe(false);
    expect(body.think).toBe(false);
    expect(body.options.num_predict).toBeGreaterThan(0);
    expect(body.format.properties.items).toBeDefined();
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[1].content).toContain('HTTP không lưu trạng thái');
  });

  const input = {
    topicName: 'HTTP',
    difficulty: 'EASY',
    count: 2,
    text: 'x',
  } as const;
  const good = {
    type: 'SINGLE',
    content: 'Cổng mặc định của HTTP?',
    options: [
      { content: '80', isCorrect: true },
      { content: '21', isCorrect: false },
    ],
    explanation: '',
    sourceExcerpt: 'HTTP dùng cổng 80.',
  };

  it('câu sai cấu trúc (sai enum, thiếu trường) bị loại và được đếm, câu đúng vẫn giữ', async () => {
    fetchMock.mockResolvedValue(
      reply(
        JSON.stringify({
          items: [
            good,
            { type: 'ESSAY', content: 'x' },
            { ...good, options: 'A' },
          ],
        }),
      ),
    );
    const out = await collect(client, input);
    expect(out.items).toEqual([good]);
    expect(out.rejected).toBe(2);
  });

  it('JSON hỏng hoặc không có danh sách thì báo AiInvalidOutputError (vẫn là lỗi dự phòng)', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"items": [ {"type": '));
    await expect(collect(client, input)).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
    fetchMock.mockResolvedValueOnce(reply('{"questions": []}'));
    const err = collect(client, input);
    await expect(err).rejects.toBeInstanceOf(AiInvalidOutputError);
    await expect(err).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it('chưa đọc được PDF: báo rõ để giảng viên dán nội dung', async () => {
    await expect(
      collect(client, {
        topicName: 'HTTP',
        difficulty: 'EASY',
        count: 1,
        pdfBase64: 'JVBERi0=',
      }),
    ).rejects.toThrow(/PDF/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('soạn bài kèm PDF cũng báo lỗi, không lặng lẽ bỏ tài liệu', async () => {
    await expect(
      draftLesson(client, {
        courseTitle: 'Toán 9',
        level: '',
        outline: [],
        title: 'Căn bậc hai',
        pdfBase64: 'JVBERi0=',
      }),
    ).rejects.toThrow(/PDF/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('giải thích: trả văn bản và số token', async () => {
    fetchMock.mockResolvedValue(reply('  Vì HTTP không lưu trạng thái.  '));
    const out = await explain(client, {
      question: 'HTTP có trạng thái không?',
      options: [
        { content: 'Có', isCorrect: false },
        { content: 'Không', isCorrect: true },
      ],
      teacherExplanation: '',
    });
    expect(out).toEqual({
      text: 'Vì HTTP không lưu trạng thái.',
      usage: { inputTokens: 120, outputTokens: 45, model: 'qwen2.5:3b' },
    });
  });

  it('Ollama tắt, lỗi HTTP, trả rỗng hay hết giờ đều thành AiUnavailableError', async () => {
    const input = { courseTitle: 'Web', weakTopics: [], unresolvedWrong: 0 };
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(advise(client, input)).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
    fetchMock.mockResolvedValueOnce(
      new Response('{"error":"model not found"}', { status: 404 }),
    );
    await expect(advise(client, input)).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
    fetchMock.mockResolvedValueOnce(reply('   '));
    await expect(advise(client, input)).rejects.toBeInstanceOf(
      AiUnavailableError,
    );
    fetchMock.mockRejectedValueOnce(
      new DOMException('The operation was aborted', 'TimeoutError'),
    );
    await expect(advise(client, input)).rejects.toThrow(/quá lâu/);
  });
});

describe('OllamaAiClient: chat', () => {
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
  const client = new OllamaAiClient(config({ OLLAMA_MODEL: 'qwen2.5:3b' }));
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as typeof fetch;
  });

  /** Giả luồng NDJSON, cố tình cắt một dòng ra hai lần gửi */
  function ndjson(lines: object[]) {
    const text = lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
    const mid = Math.floor(text.length / 2);
    const enc = new TextEncoder();
    return new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(enc.encode(text.slice(0, mid)));
          c.enqueue(enc.encode(text.slice(mid)));
          c.close();
        },
      }),
      { status: 200 },
    );
  }

  it('gửi stream: true, chữ đến dần, đọc số token ở dòng cuối', async () => {
    fetchMock.mockResolvedValue(
      ndjson([
        { message: { content: 'Xin ' } },
        { message: { content: 'chào' } },
        {
          message: { content: '' },
          done: true,
          prompt_eval_count: 30,
          eval_count: 2,
        },
      ]),
    );
    const parts: string[] = [];
    const out = await client.chat({
      system: 'sys',
      messages: [{ role: 'user', content: 'Chào' }],
      onText: (d) => parts.push(d),
      signal: new AbortController().signal,
    });
    expect(parts.join('')).toBe('Xin chào');
    expect(out.usage).toEqual({
      inputTokens: 30,
      outputTokens: 2,
      model: 'qwen2.5:3b',
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string) as {
      stream: boolean;
      messages: { role: string }[];
    };
    expect(body.stream).toBe(true);
    expect(body.messages.map((m) => m.role)).toEqual(['system', 'user']);
  });

  it('dòng lỗi giữa luồng hoặc không có chữ nào thành AiUnavailableError', async () => {
    const args = {
      system: 's',
      messages: [{ role: 'user' as const, content: 'x' }],
      onText: () => undefined,
      signal: new AbortController().signal,
    };
    fetchMock.mockResolvedValueOnce(ndjson([{ error: 'model not found' }]));
    await expect(client.chat(args)).rejects.toBeInstanceOf(AiUnavailableError);
    fetchMock.mockResolvedValueOnce(ndjson([{ done: true }]));
    await expect(client.chat(args)).rejects.toBeInstanceOf(AiUnavailableError);
  });
});

describe('fitHistory: cắt lịch sử cho vừa ngữ cảnh', () => {
  const turn = (role: 'user' | 'assistant', n: number) => ({
    role,
    content: 'x'.repeat(n),
  });

  it('giữ lượt gần nhất vừa ngân sách, lượt đầu là câu hỏi', () => {
    const history = [
      turn('user', 50),
      turn('assistant', 50),
      turn('user', 50),
      turn('assistant', 50),
      turn('user', 50),
    ];
    // 160: vừa 3 lượt cuối (150 ký tự), bắt đầu bằng câu hỏi
    expect(fitHistory(history, 160)).toEqual(history.slice(2));
    // 110: vừa 2 lượt cuối nhưng lượt đầu là trả lời của AI nên bỏ, còn câu hỏi cuối
    expect(fitHistory(history, 110)).toEqual([turn('user', 50)]);
    expect(fitHistory(history, 10_000)).toEqual(history);
  });

  it('câu hỏi cuối quá dài vẫn giữ, bị cắt cho vừa', () => {
    const out = fitHistory([turn('user', 500)], 100);
    expect(out).toEqual([turn('user', 100)]);
  });

  it('10 lượt dài vẫn vừa CHAT_BUDGET_CHARS', () => {
    const history = Array.from({ length: 20 }, (_, i) =>
      turn(i % 2 ? 'assistant' : 'user', 2000),
    );
    const out = fitHistory(history, CHAT_BUDGET_CHARS);
    expect(out.reduce((n, m) => n + m.content.length, 0)).toBeLessThanOrEqual(
      CHAT_BUDGET_CHARS,
    );
    expect(out[0].role).toBe('user');
    expect(out.at(-1)).toEqual(history.at(-1));
  });
});
