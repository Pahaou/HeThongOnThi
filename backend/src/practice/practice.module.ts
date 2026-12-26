import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AI_EXPLANATION_QUEUE } from './practice.service';
import { BlueprintsService } from './blueprints.service';
import {
  BlueprintsController,
  PracticeController,
} from './practice.controller';
import { PracticeService } from './practice.service';
import { StatsService } from './stats.service';

@Module({
  imports: [BullModule.registerQueue({ name: AI_EXPLANATION_QUEUE })],
  controllers: [PracticeController, BlueprintsController],
  providers: [PracticeService, BlueprintsService, StatsService],
  exports: [PracticeService, StatsService],
})
export class PracticeModule {}
