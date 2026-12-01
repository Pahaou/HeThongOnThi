import { ConfigService } from '@nestjs/config';
import {
  AnthropicAiClient,
  DEFAULT_FAST_MODEL,
  DEFAULT_MODEL,
  fallbackParams,
} from './ai-client';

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
