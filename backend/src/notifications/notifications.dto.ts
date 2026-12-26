import { Type } from 'class-transformer';
import {
  ArrayUnique,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { NotificationType } from '../generated/prisma/client';

export class ReadDto {
  @IsOptional()
  @IsUUID()
  id?: string;
}

export class NotificationSettingsDto {
  // Nhắc chuỗi bật/tắt ở phần cài đặt chuỗi ngày học, cùng chỗ với giờ nhắc
  @IsIn(
    Object.values(NotificationType).filter(
      (t) => t !== NotificationType.STREAK,
    ),
    { each: true },
  )
  @ArrayUnique()
  muted!: NotificationType[];
}

/** Server sẽ gửi request tới địa chỉ này nên chỉ nhận máy chủ đẩy của các trình duyệt. */
const PUSH_HOSTS =
  /^https:\/\/(fcm\.googleapis\.com|([\w-]+\.)+push\.services\.mozilla\.com|updates\.push\.services\.mozilla\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)+notify\.windows\.com)\//;

export class PushEndpointDto {
  @IsString()
  @MaxLength(1000)
  @Matches(PUSH_HOSTS, { message: 'Địa chỉ nhận thông báo không hợp lệ' })
  endpoint!: string;
}

class PushKeysDto {
  @Matches(/^[\w-]{80,100}={0,2}$/)
  p256dh!: string;

  @Matches(/^[\w-]{20,30}={0,2}$/)
  auth!: string;
}

export class PushSubscriptionDto extends PushEndpointDto {
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys!: PushKeysDto;
}
