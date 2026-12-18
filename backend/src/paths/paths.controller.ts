import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import type { JwtPayload } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../generated/prisma/client';
import {
  CreatePathDto,
  SetPathCoursesDto,
  UnlockRuleDto,
  UpdatePathDto,
} from './dto/path.dto';
import { PathsService } from './paths.service';

@Controller('paths')
export class PathsController {
  constructor(private readonly paths: PathsService) {}

  @Public()
  @Get()
  list() {
    return this.paths.list();
  }

  @Public()
  @Get(':slug')
  detail(
    @Param('slug') slug: string,
    @CurrentUser() viewer: JwtPayload | undefined,
  ) {
    return this.paths.detail(slug, viewer);
  }
}

const Id = () => Param('id', ParseUUIDPipe);

@Roles(Role.INSTRUCTOR)
@Controller('manage/paths')
export class ManagePathsController {
  constructor(private readonly paths: PathsService) {}

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Get()
  list(@CurrentUser() actor: JwtPayload) {
    return this.paths.listManaged(actor);
  }

  @Post()
  create(@CurrentUser() actor: JwtPayload, @Body() dto: CreatePathDto) {
    return this.paths.create(actor, dto);
  }

  @Get(':id')
  get(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.paths.getManaged(actor, id);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Patch(':id')
  update(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: UpdatePathDto,
  ) {
    return this.paths.update(actor, id, dto);
  }

  @Roles(Role.INSTRUCTOR, Role.ADMIN)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentUser() actor: JwtPayload, @Id() id: string) {
    return this.paths.remove(actor, id);
  }

  @Put(':id/courses')
  setCourses(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Body() dto: SetPathCoursesDto,
  ) {
    return this.paths.setCourses(actor, id, dto);
  }

  @Put(':id/courses/:courseId/unlock-rule')
  setUnlockRule(
    @CurrentUser() actor: JwtPayload,
    @Id() id: string,
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: UnlockRuleDto,
  ) {
    return this.paths.setUnlockRule(actor, id, courseId, dto);
  }
}
