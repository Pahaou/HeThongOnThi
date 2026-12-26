import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import {
  AiCallStatus,
  AiFeature,
  Difficulty,
} from '../generated/prisma/client';
import { assertLearner } from '../practice/learner-access';
import { PracticeService } from '../practice/practice.service';
import { loadPools, poolKey } from '../practice/question-pool';
import { StatsService } from '../practice/stats.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeContent } from '../questions/normalize';
import {
  AI_CLIENT,
  type AiClient,
  AiInvalidOutputError,
  AiUnavailableError,
  type AiUsageInfo,
} from './ai-client';
import * as tasks from './ai-tasks';
import { AiUsageService } from './ai-usage.service';
import { AiMockDto, WeaknessMockDto } from './dto/ai.dto';

const MAX_MOCK_QUESTIONS = 50;
const WEAKNESS_QUESTIONS = 20;
const WEAKNESS_MINUTES = 30;
const DIFFICULTIES = [Difficulty.EASY, Difficulty.MEDIUM, Difficulty.HARD];

/**
 * Đề thi thử bằng AI (FR-29, ADR-006): AI chỉ chuyển yêu cầu bằng lời thành
 * cấu hình ma trận; server kiểm tra, chọn câu bằng thuật toán thi thử và chấm.
 */
@Injectable()
export class MockService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly practices: PracticeService,
    private readonly stats: StatsService,
    @Inject(AI_CLIENT) private readonly ai: AiClient,
    private readonly usage: AiUsageService,
  ) {}

  async fromRequest(user: JwtPayload, dto: AiMockDto) {
    await assertLearner(this.prisma, user, dto.courseId);
    const topics = await this.prisma.topic.findMany({
      where: { courseId: dto.courseId },
      orderBy: { name: 'asc' },
    });
    if (topics.length === 0) {
      throw new BadRequestException('Khóa học chưa có chủ đề nào');
    }
    const pools = await loadPools(this.prisma, dto.courseId);
    const count = (topicId: string, d: Difficulty) =>
      pools.get(poolKey(topicId, d))?.length ?? 0;

    await this.usage.assertQuota(user.sub, AiFeature.MOCK_CONFIG);
    let config: tasks.MockConfig;
    let usage: AiUsageInfo;
    try {
      ({ data: config, usage } = await tasks.configureMock(this.ai, {
        topics: topics.map((t) => ({
          name: t.name,
          EASY: count(t.id, Difficulty.EASY),
          MEDIUM: count(t.id, Difficulty.MEDIUM),
          HARD: count(t.id, Difficulty.HARD),
        })),
        request: dto.request.trim(),
      }));
    } catch (e) {
      await this.fail(user, e);
      throw e;
    }

    // Cấu hình AI phải hợp lệ mới tạo đề; sai thì không tạo gì
    const byName = new Map(topics.map((t) => [normalizeContent(t.name), t]));
    const rules: { topicId: string; difficulty: Difficulty; count: number }[] =
      [];
    const keys = new Set<string>();
    let why: string | null = null;
    for (const r of config.rules) {
      const topic = byName.get(normalizeContent(r.topic));
      if (!topic) why = `chủ đề lạ "${r.topic}"`;
      else if (r.count < 1 || r.count > MAX_MOCK_QUESTIONS)
        why = `số câu ${r.count}`;
      else if (keys.has(poolKey(topic.id, r.difficulty)))
        why = 'trùng chủ đề và độ khó';
      else {
        keys.add(poolKey(topic.id, r.difficulty));
        rules.push({
          topicId: topic.id,
          difficulty: r.difficulty,
          count: r.count,
        });
      }
      if (why) break;
    }
    const total = rules.reduce((n, r) => n + r.count, 0);
    if (!why && rules.length === 0) why = 'không có dòng nào';
    if (!why && total > MAX_MOCK_QUESTIONS)
      why = `tổng ${total} câu, tối đa ${MAX_MOCK_QUESTIONS}`;
    if (!why && (config.durationMin < 5 || config.durationMin > 180)) {
      why = `${config.durationMin} phút`;
    }
    if (why) {
      await this.fail(
        user,
        new AiInvalidOutputError(`AI cấu hình đề không hợp lệ (${why})`),
        usage,
      );
    }

    await this.usage.log(
      user.sub,
      AiFeature.MOCK_CONFIG,
      AiCallStatus.SUCCESS,
      usage,
    );
    const includePersonal = !!dto.includePersonal;
    return this.practices.startCustomMock(user, dto.courseId, {
      title: `Đề AI: ${config.title.trim().slice(0, 150) || dto.request.slice(0, 60)}`,
      durationSec: config.durationMin * 60,
      rules,
      includePersonal,
      spec: { source: 'AI', request: dto.request, rules, includePersonal },
    });
  }

  /**
   * Đề theo điểm yếu: không cần AI. Lấy các chủ đề có tỉ lệ đúng thấp nhất
   * (thống kê sẵn có), chia đều số câu, độ khó nào còn câu thì lấy.
   */
  async fromWeakness(user: JwtPayload, dto: WeaknessMockDto) {
    const overview = await this.stats.overview(user, dto.courseId);
    const weak = overview.byTopic
      .filter((t) => t.accuracy !== null)
      .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))
      .slice(0, 3);
    if (weak.length === 0) {
      throw new BadRequestException(
        'Bạn chưa làm câu nào nên chưa biết điểm yếu; hãy ôn tập vài lượt trước',
      );
    }
    const pools = await loadPools(this.prisma, dto.courseId);
    const rules: { topicId: string; difficulty: Difficulty; count: number }[] =
      [];
    let left = WEAKNESS_QUESTIONS;
    weak.forEach((t, i) => {
      // Chia đều phần còn lại cho các chủ đề chưa xét
      let want = Math.ceil(left / (weak.length - i));
      for (const d of DIFFICULTIES) {
        const take = Math.min(want, pools.get(poolKey(t.id, d))?.length ?? 0);
        if (take > 0) rules.push({ topicId: t.id, difficulty: d, count: take });
        want -= take;
        left -= take;
      }
    });
    if (rules.length === 0) {
      throw new BadRequestException(
        'Kho câu hỏi của các chủ đề yếu đang trống',
      );
    }
    return this.practices.startCustomMock(user, dto.courseId, {
      title: `Đề theo điểm yếu: ${weak.map((t) => t.name).join(', ')}`,
      durationSec: WEAKNESS_MINUTES * 60,
      rules,
      includePersonal: false,
      spec: { source: 'WEAKNESS', rules, includePersonal: false },
    });
  }

  private async fail(
    user: JwtPayload,
    e: unknown,
    usage?: AiUsageInfo,
  ): Promise<never> {
    await this.usage.log(
      user.sub,
      AiFeature.MOCK_CONFIG,
      AiCallStatus.FAILED,
      usage,
      e,
    );
    if (e instanceof AiUnavailableError) {
      throw new ServiceUnavailableException(
        `${e.message}. Bạn vẫn có thể chọn đề thi thử có sẵn.`,
      );
    }
    throw e;
  }
}
