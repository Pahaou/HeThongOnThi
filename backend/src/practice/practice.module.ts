import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AI_EXPLANATION_QUEUE } from './practice.service';
import { AdaptiveService } from './adaptive.service';
import { BlueprintsService } from './blueprints.service';
import {
  CalibrationProcessor,
  IRT_CALIBRATION_QUEUE,
} from './calibration.processor';
import {
  BlueprintsController,
  PracticeController,
} from './practice.controller';
import { PracticeService } from './practice.service';
import { StatsService } from './stats.service';

@Module({
  imports: [
    BullModule.registerQueue({ name: AI_EXPLANATION_QUEUE }),
    BullModule.registerQueue({ name: IRT_CALIBRATION_QUEUE }),
  ],
  controllers: [PracticeController, BlueprintsController],
  providers: [
    PracticeService,
    BlueprintsService,
    StatsService,
    AdaptiveService,
    CalibrationProcessor,
  ],
  exports: [PracticeService, StatsService, AdaptiveService],
})
export class PracticeModule {}
