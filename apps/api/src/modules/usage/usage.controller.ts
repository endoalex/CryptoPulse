import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UsageService } from './usage.service';

@ApiTags('usage')
@ApiBearerAuth()
@Controller('developer/usage')
export class UsageController {
  constructor(private readonly usage: UsageService) {}

  @Get()
  summary(@CurrentUser() user: AuthenticatedUser, @Query('apiKeyId') apiKeyId?: string) {
    return this.usage.summary(user.id, apiKeyId);
  }
}
