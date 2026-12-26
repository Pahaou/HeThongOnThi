import { Global, Module } from '@nestjs/common';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';
import { MaintenanceService } from './maintenance.service';

// Global: module khóa học hỏi trạng thái bảo trì trước khi tạo khóa
@Global()
@Module({
  controllers: [IncidentsController],
  providers: [IncidentsService, MaintenanceService],
  exports: [MaintenanceService],
})
export class IncidentsModule {}
