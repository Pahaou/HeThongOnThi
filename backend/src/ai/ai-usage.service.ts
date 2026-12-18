import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiCallStatus, AiFeature } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AI_CLIENT,
  type AiClient,
  type AiTier,
  type AiUsageInfo,
} from './ai-client';

/**
 * Mỗi tính năng: biến môi trường đặt số lượt/24 giờ, số lượt mặc định, loại
 * model (main: GEMINI_MODEL, fast: GEMINI_MODEL_FAST; ADR-007). Một bảng để không sót tính năng mới.
 */
export const AI_FEATURES: Record<
  AiFeature,
  { env: string; limit: number; tier: AiTier }
> = {
  GENERATE_QUESTIONS: { env: 'AI_LIMIT_GENERATE', limit: 20, tier: 'main' },
  EXPLAIN: { env: 'AI_LIMIT_EXPLAIN', limit: 30, tier: 'fast' },
  ADVICE: { env: 'AI_LIMIT_ADVICE', limit: 10, tier: 'fast' },
  CHAT: { env: 'AI_LIMIT_CHAT', limit: 50, tier: 'main' },
  REVIEW_QUESTIONS: { env: 'AI_LIMIT_REVIEW', limit: 20, tier: 'main' },
  FILL_EXPLANATIONS: {
    env: 'AI_LIMIT_FILL_EXPLANATIONS',
    limit: 10,
    tier: 'fast',
  },
  SUGGEST_BLUEPRINT: { env: 'AI_LIMIT_BLUEPRINT', limit: 10, tier: 'main' },
  EXAM_SUMMARY: { env: 'AI_LIMIT_EXAM_SUMMARY', limit: 10, tier: 'fast' },
  PERSONAL_QUESTIONS: {
    env: 'AI_LIMIT_PERSONAL_QUESTIONS',
    limit: 10,
    tier: 'main',
  },
  MOCK_CONFIG: { env: 'AI_LIMIT_MOCK', limit: 10, tier: 'fast' },
  MOCK_ANALYSIS: { env: 'AI_LIMIT_MOCK_ANALYSIS', limit: 10, tier: 'fast' },
  DRAFT_LESSON: { env: 'AI_LIMIT_DRAFT_LESSON', limit: 10, tier: 'main' },
};

// Dùng chung cho cả hệ thống; đổi bằng AI_DAILY_TOKEN_BUDGET
const DEFAULT_DAILY_TOKEN_BUDGET = 250_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Đếm lượt và ghi nhật ký `ai_usages` cho mọi tính năng AI. */
@Injectable()
export class AiUsageService {
  private readonly limits: Record<AiFeature, number>;
  private readonly dailyTokenBudget: number;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    config: ConfigService,
  ) {
    this.limits = Object.fromEntries(
      Object.entries(AI_FEATURES).map(([feature, f]) => [
        feature,
        Number(config.get(f.env) ?? f.limit) || f.limit,
      ]),
    ) as Record<AiFeature, number>;
    this.dailyTokenBudget =
      Number(config.get('AI_DAILY_TOKEN_BUDGET')) || DEFAULT_DAILY_TOKEN_BUDGET;
  }

  /** Tổng token 24 giờ qua của mọi người, kể cả lượt lỗi đã tốn token, còn dưới ngân sách. */
  private async withinBudget(): Promise<boolean> {
    const { _sum } = await this.prisma.aiUsage.aggregate({
      where: { createdAt: { gte: new Date(Date.now() - DAY_MS) } },
      _sum: { inputTokens: true, outputTokens: true },
    });
    return (
      (_sum.inputTokens ?? 0) + (_sum.outputTokens ?? 0) < this.dailyTokenBudget
    );
  }

  limit(feature: AiFeature): number {
    return this.limits[feature];
  }

  private async withinLimit(
    userId: string,
    feature: AiFeature,
  ): Promise<boolean> {
    // Chỉ lượt AI trả lời thành công mới bị trừ: AI lỗi hay chưa bật (dự phòng) thì không,
    // kẻo mỗi lần mở trang lúc AI tắt đã tiêu hết lượt của ngày
    const used = await this.prisma.aiUsage.count({
      where: {
        userId,
        feature,
        status: AiCallStatus.SUCCESS,
        createdAt: { gte: new Date(Date.now() - DAY_MS) },
      },
    });
    return used < this.limits[feature];
  }

  async withinQuota(userId: string, feature: AiFeature): Promise<boolean> {
    return (
      (await this.withinBudget()) && (await this.withinLimit(userId, feature))
    );
  }

  async assertQuota(userId: string, feature: AiFeature) {
    if (!(await this.withinBudget())) {
      throw new ServiceUnavailableException(
        'Hệ thống đã dùng hết ngân sách AI trong 24 giờ, hãy thử lại sau',
      );
    }
    if (!(await this.withinLimit(userId, feature))) {
      throw new HttpException(
        `Bạn đã dùng hết ${this.limits[feature]} lượt AI trong 24 giờ, hãy thử lại sau`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async log(
    userId: string,
    feature: AiFeature,
    status: AiCallStatus,
    usage?: AiUsageInfo,
    error?: unknown,
  ) {
    // Lượt lỗi vẫn có thể đã tốn token (trả lời hỏng, bị cắt, sai cấu trúc)
    usage ??= (error as { usage?: AiUsageInfo } | undefined)?.usage;
    await this.prisma.aiUsage.create({
      data: {
        userId,
        feature,
        status,
        inputTokens: usage?.inputTokens ?? 0,
        outputTokens: usage?.outputTokens ?? 0,
        // Lượt lỗi không có usage: ghi model đã được gọi cho tính năng này
        model:
          usage?.model ??
          (AI_FEATURES[feature].tier === 'fast'
            ? this.ai.fastModel
            : this.ai.model),
        error: error instanceof Error ? error.message.slice(0, 500) : undefined,
      },
    });
  }
}
