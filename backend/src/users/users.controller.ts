import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RegisterDto } from '../auth/dto/register.dto';
import { Role } from '../generated/prisma/client';
import { UpdateStatusDto } from './dto/update-status.dto';
import { UsersService } from './users.service';

@Roles(Role.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  findAll() {
    return this.users.findAll();
  }

  /** Cấp tài khoản giảng viên: chỉ admin, dùng được ngay */
  @Post()
  createInstructor(@Body() dto: RegisterDto) {
    return this.users.createInstructor(dto);
  }

  @Patch(':id/status')
  setStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.users.setStatus(id, dto.active);
  }

  /** Người dùng quên mật khẩu: trả mật khẩu tạm đúng một lần, DB chỉ lưu hash */
  @Post(':id/reset-password')
  @HttpCode(HttpStatus.OK)
  resetPassword(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.resetPassword(id);
  }
}
