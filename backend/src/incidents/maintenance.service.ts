import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { IncidentFeature } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MaintenanceDto } from './incidents.dto';

const DEFAULT_MS = 2 * 60 * 60 * 1000;

@Injectable()
export class MaintenanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** Hết giờ dự kiến vẫn là đang bảo trì: chỉ admin mới tắt được. */
  find(feature: IncidentFeature) {
    return this.prisma.featureMaintenance.findUnique({ where: { feature } });
  }

  async assertAvailable(feature: IncidentFeature) {
    if (await this.find(feature)) {
      throw new ServiceUnavailableException({
        code: 'FEATURE_MAINTENANCE',
        message:
          'Chức năng đang bảo trì. Bản nháp của bạn vẫn được giữ, vui lòng quay lại sau.',
      });
    }
  }

  /** Bật, hoặc gia hạn khi đang bật. */
  start(feature: IncidentFeature, dto: MaintenanceDto) {
    const expectedEndAt = dto.expectedEndAt
      ? new Date(dto.expectedEndAt)
      : new Date(Date.now() + DEFAULT_MS);
    if (expectedEndAt.getTime() <= Date.now()) {
      throw new BadRequestException('Thời gian dự kiến xong phải ở tương lai');
    }
    const data = { reason: dto.reason, expectedEndAt };
    return this.prisma.featureMaintenance.upsert({
      where: { feature },
      create: { feature, ...data },
      update: data,
    });
  }

  async stop(feature: IncidentFeature) {
    await this.prisma.featureMaintenance.deleteMany({ where: { feature } });
  }
}
