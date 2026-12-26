import { IsBoolean, IsInt, Matches, Max, Min } from 'class-validator';

export class CalendarQueryDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'Tháng phải có dạng YYYY-MM' })
  month: string;
}

export class StreakSettingsDto {
  @IsBoolean()
  remindEnabled: boolean;

  @IsInt()
  @Min(0)
  @Max(23)
  remindHour: number;
}
