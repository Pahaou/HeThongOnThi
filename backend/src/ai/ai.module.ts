import { Module } from '@nestjs/common';
import { PracticeModule } from '../practice/practice.module';
import { AI_CLIENT, GeminiAiClient } from './ai-client';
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

@Module({
  imports: [PracticeModule],
  controllers: [AiController, PersonalController],
  providers: [
    AiService,
    AiUsageService,
    ExamLockGuard,
    ExamSummaryService,
    PersonalService,
    MockService,
    ChatService,
    MockAnalysisService,
    { provide: AI_CLIENT, useClass: GeminiAiClient },
  ],
  // Dùng lại ở các module AI khác (đếm lượt, khóa trong giờ thi, gọi AI)
  exports: [AI_CLIENT, AiUsageService, ExamLockGuard],
})
export class AiModule {}
