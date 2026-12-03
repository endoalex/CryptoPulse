import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiKeysService } from './api-keys.service';

class CreateKeyDto {
  @IsString() @MinLength(2) @MaxLength(60) name!: string;
  @IsOptional() @IsIn(['live', 'test']) mode?: 'live' | 'test';
}

class RenameKeyDto {
  @IsString() @MinLength(2) @MaxLength(60) name!: string;
}

@ApiTags('api-keys')
@ApiBearerAuth()
@Controller('developer/api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.apiKeys.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateKeyDto) {
    return this.apiKeys.create(user.id, dto.name, dto.mode ?? 'live');
  }

  @Patch(':id')
  rename(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: RenameKeyDto) {
    return this.apiKeys.rename(user.id, id, dto.name);
  }

  @Delete(':id')
  revoke(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.apiKeys.revoke(user.id, id);
  }

  @Get(':id/usage')
  usage(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.apiKeys.usageFor(user.id, id);
  }
}
