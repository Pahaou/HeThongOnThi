import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CoursesModule } from '../courses/courses.module';
import { PracticeModule } from '../practice/practice.module';
import {
  AI_CLIENT,
  type AiClient,
  CHAT_AI_CLIENT,
  GeminiAiClient,
} from './ai-client';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AiUsageService } from './ai-usage.service';
import { ExamLockGuard } from './exam-lock.guard';
import { ExamSummaryService } from './exam-summary.service';
import { ChatService } from './chat.service';
import { MockAnalysisService } from './mock-analysis.service';
import { MockService } from './mock.service';
import { PersonalController } from './personal.controller';
import { PersonalService } from './personal.service';
import { QuickAnswerService } from './quick-answer.service';
import { OllamaAiClient } from './ollama-client';
import { ExplanationProcessor } from './explanation.processor';

@Module({
  imports: [PracticeModule, CoursesModule],
  controllers: [AiController, PersonalController],
  providers: [
    AiService,
    AiUsageService,
    ExamLockGuard,
    ExamSummaryService,
    PersonalService,
    MockService,
    ChatService,
    QuickAnswerService,
    MockAnalysisService,
    ExplanationProcessor,
    { provide: AI_CLIENT, useClass: GeminiAiClient },
    {
      provide: CHAT_AI_CLIENT,
      inject: [ConfigService, AI_CLIENT],
      // CHAT_PROVIDER=ollama: chat chạy trên máy (miễn phí); các tính năng khác vẫn dùng Gemini
      useFactory: (config: ConfigService, main: AiClient) =>
        config.get<string>('CHAT_PROVIDER') === 'ollama'
          ? new OllamaAiClient(config)
          : main,
    },
  ],
  // Dùng lại ở các module AI khác (đếm lượt, khóa trong giờ thi, gọi AI)
  exports: [AI_CLIENT, AiUsageService, ExamLockGuard],
})
export class AiModule {}
