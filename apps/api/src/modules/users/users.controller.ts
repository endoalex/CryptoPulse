import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UsersService } from './users.service';

class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(80) displayName?: string;
  @IsOptional() @IsString() @MaxLength(60) country?: string;
  @IsOptional() @IsString() @MaxLength(60) timezone?: string;
  @IsOptional() @IsString() @MaxLength(120) company?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(500) bio?: string;
  @IsOptional() @IsString() theme?: string;
  @IsOptional() @IsString() baseCurrency?: string;
  @IsOptional() @IsBoolean() marketingOptIn?: boolean;
}

class SymbolDto {
  @IsString() @MaxLength(20) symbol!: string;
}

class CreateWatchlistDto {
  @IsString() @MaxLength(60) name!: string;
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.users.me(user.id);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto);
  }

  @Get('me/favorites')
  favorites(@CurrentUser() user: AuthenticatedUser) {
    return this.users.listFavorites(user.id);
  }

  @Post('me/favorites')
  addFavorite(@CurrentUser() user: AuthenticatedUser, @Body() dto: SymbolDto) {
    return this.users.addFavorite(user.id, dto.symbol);
  }

  @Delete('me/favorites/:symbol')
  removeFavorite(@CurrentUser() user: AuthenticatedUser, @Param('symbol') symbol: string) {
    return this.users.removeFavorite(user.id, symbol);
  }

  @Get('me/watchlists')
  watchlists(@CurrentUser() user: AuthenticatedUser) {
    return this.users.listWatchlists(user.id);
  }

  @Post('me/watchlists')
  createWatchlist(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateWatchlistDto) {
    return this.users.createWatchlist(user.id, dto.name);
  }

  @Delete('me/watchlists/:id')
  deleteWatchlist(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.users.deleteWatchlist(user.id, id);
  }

  @Post('me/watchlists/:id/items')
  addItem(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string, @Body() dto: SymbolDto) {
    return this.users.addToWatchlist(user.id, id, dto.symbol);
  }

  @Delete('me/watchlists/:id/items/:symbol')
  removeItem(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('symbol') symbol: string,
  ) {
    return this.users.removeFromWatchlist(user.id, id, symbol);
  }

  @Get('me/notifications')
  notifications(@CurrentUser() user: AuthenticatedUser, @Query('unread') unread?: string) {
    return this.users.listNotifications(user.id, unread === 'true');
  }

  @Patch('me/notifications/:id/read')
  readNotification(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.users.markNotificationRead(user.id, id);
  }
}
