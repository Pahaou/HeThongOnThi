import { ConfigService } from '@nestjs/config';
import { AiInvalidOutputError, AiUnavailableError } from './ai-client';
import { advise, explain, generateQuestions } from './ai-tasks';
import { OllamaAiClient } from './ollama-client';

const config = (env: Record<string, string>) =>
  ({ get: (k: string) => env[k] }) as unknown as ConfigService;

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
    global.fetch = fetchMock;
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
      },
    ];
    fetchMock.mockResolvedValue(reply(JSON.stringify({ items: questions })));

    const out = await generateQuestions(client, {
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
    const out = await generateQuestions(client, input);
    expect(out.items).toEqual([good]);
    expect(out.rejected).toBe(2);
  });

  it('JSON hỏng hoặc không có danh sách thì báo AiInvalidOutputError (vẫn là lỗi dự phòng)', async () => {
    fetchMock.mockResolvedValueOnce(reply('{"items": [ {"type": '));
    await expect(generateQuestions(client, input)).rejects.toBeInstanceOf(
      AiInvalidOutputError,
    );
    fetchMock.mockResolvedValueOnce(reply('{"questions": []}'));
    const err = generateQuestions(client, input);
    await expect(err).rejects.toBeInstanceOf(AiInvalidOutputError);
    await expect(err).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it('chưa đọc được PDF: báo rõ để giảng viên dán nội dung', async () => {
    await expect(
      generateQuestions(client, {
        topicName: 'HTTP',
        difficulty: 'EASY',
        count: 1,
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
