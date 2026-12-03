import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AdminService } from './admin.service';

class StatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED']) status!: 'ACTIVE' | 'SUSPENDED';
}
class RoleDto {
  @IsString() role!: string;
}
class JobDto {
  @IsString() job!: string;
}

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Roles(RoleName.ADMIN, RoleName.SUPERADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('overview')
  overview() {
    return this.admin.overview();
  }

  @Get('users')
  users(@Query('search') search?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.admin.users({ search, page: page ? Number(page) : 1, limit: limit ? Number(limit) : 25 });
  }

  @Patch('users/:id/status')
  setStatus(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: StatusDto) {
    return this.admin.setUserStatus(user.id, id, dto.status);
  }

  @Post('users/:id/roles')
  assignRole(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: RoleDto) {
    return this.admin.assignRole(user.id, id, dto.role);
  }

  @Get('api-keys')
  apiKeys(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.admin.apiKeys({ page: page ? Number(page) : 1, limit: limit ? Number(limit) : 25 });
  }

  @Get('plans')
  plans() {
    return this.admin.plans();
  }

  @Get('billing')
  billing() {
    return this.admin.billing();
  }

  @Get('infrastructure')
  infrastructure() {
    return this.admin.infrastructure();
  }

  @Get('audit-logs')
  audit(@Query('limit') limit?: string) {
    return this.admin.auditLogs(limit ? Number(limit) : 100);
  }

  @Post('jobs/run')
  runJob(@Body() dto: JobDto) {
    return this.admin.triggerJob(dto.job);
  }
}
