import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import {
  AI_EXPLANATION_QUEUE,
  type PrewarmJob,
} from '../practice/practice.service';
import { AiService } from './ai.service';

/** Sinh sẵn giải thích AI cho các câu sai của bài vừa nộp. */
@Processor(AI_EXPLANATION_QUEUE, { concurrency: 2 })
export class ExplanationProcessor extends WorkerHost {
  constructor(private readonly ai: AiService) {
    super();
  }

  process({ data }: Job<PrewarmJob>) {
    return this.ai.prewarmExplanations(data.userId, data.questionIds);
  }
}
