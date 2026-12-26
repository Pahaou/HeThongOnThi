import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { IncidentFeature, IncidentStatus } from '../generated/prisma/client';

const Trim = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );

/** Người gửi và thời gian do server tự ghi, không nhận từ client. */
export class ReportDto {
  @IsEnum(IncidentFeature)
  feature!: IncidentFeature;

  @Matches(/^[A-Z0-9_]{2,40}$/)
  errorCode!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(2000)
  message?: string;

  @IsOptional()
  @IsUUID()
  draftId?: string;
}

export class IncidentStatusDto {
  @IsEnum(IncidentStatus)
  status!: IncidentStatus;
}

export class MaintenanceDto {
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason!: string;

  /** Bỏ trống = 2 giờ kể từ bây giờ. */
  @IsOptional()
  @IsDateString()
  expectedEndAt?: string;
}
