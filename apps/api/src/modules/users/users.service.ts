import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true, roles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    const subscription = await this.prisma.subscription.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'TRIALING', 'PAST_DUE'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      emailVerified: user.emailVerified,
      status: user.status,
      isDeveloper: user.isDeveloper,
      createdAt: user.createdAt,
      roles: user.roles.map((r) => r.role.name),
      profile: user.profile,
      subscription: subscription
        ? {
            plan: subscription.plan.slug,
            planName: subscription.plan.name,
            status: subscription.status,
            currentPeriodEnd: subscription.currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          }
        : { plan: 'free', planName: 'Free', status: 'ACTIVE', currentPeriodEnd: null, cancelAtPeriodEnd: false },
    };
  }

  async updateProfile(
    userId: string,
    data: {
      displayName?: string;
      country?: string;
      timezone?: string;
      company?: string;
      website?: string;
      bio?: string;
      theme?: string;
      baseCurrency?: string;
      marketingOptIn?: boolean;
    },
  ) {
    if (data.website && !/^https?:\/\//.test(data.website)) {
      throw new BadRequestException('website must start with http:// or https://');
    }
    if (data.baseCurrency && !/^[A-Z]{3,5}$/.test(data.baseCurrency)) {
      throw new BadRequestException('baseCurrency must be an ISO currency or quote asset code');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { displayName: data.displayName },
    });
    return this.prisma.userProfile.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  // ── favorites ──
  async listFavorites(userId: string) {
    return this.prisma.favorite.findMany({
      where: { userId },
      include: { asset: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async addFavorite(userId: string, symbol: string) {
    const asset = await this.prisma.asset.findUnique({ where: { symbol: symbol.toUpperCase() } });
    if (!asset) throw new NotFoundException(`Unknown asset ${symbol}`);
    await this.prisma.favorite.upsert({
      where: { userId_assetId: { userId, assetId: asset.id } },
      create: { userId, assetId: asset.id },
      update: {},
    });
    return { ok: true, symbol: asset.symbol };
  }

  async removeFavorite(userId: string, symbol: string) {
    const asset = await this.prisma.asset.findUnique({ where: { symbol: symbol.toUpperCase() } });
    if (!asset) throw new NotFoundException(`Unknown asset ${symbol}`);
    await this.prisma.favorite.deleteMany({ where: { userId, assetId: asset.id } });
    return { ok: true };
  }

  // ── watchlists ──
  async listWatchlists(userId: string) {
    return this.prisma.watchlist.findMany({
      where: { userId },
      include: { items: { include: { asset: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createWatchlist(userId: string, name: string) {
    return this.prisma.watchlist.create({ data: { userId, name: name.trim() } });
  }

  async deleteWatchlist(userId: string, id: string) {
    const list = await this.prisma.watchlist.findFirst({ where: { id, userId } });
    if (!list) throw new NotFoundException('Watchlist not found');
    await this.prisma.watchlist.delete({ where: { id } });
    return { ok: true };
  }

  async addToWatchlist(userId: string, watchlistId: string, symbol: string) {
    const list = await this.prisma.watchlist.findFirst({ where: { id: watchlistId, userId } });
    if (!list) throw new NotFoundException('Watchlist not found');
    const asset = await this.prisma.asset.findUnique({ where: { symbol: symbol.toUpperCase() } });
    if (!asset) throw new NotFoundException(`Unknown asset ${symbol}`);
    await this.prisma.watchlistItem.upsert({
      where: { watchlistId_assetId: { watchlistId, assetId: asset.id } },
      create: { watchlistId, assetId: asset.id },
      update: {},
    });
    return { ok: true };
  }

  async removeFromWatchlist(userId: string, watchlistId: string, symbol: string) {
    const list = await this.prisma.watchlist.findFirst({ where: { id: watchlistId, userId } });
    if (!list) throw new NotFoundException('Watchlist not found');
    const asset = await this.prisma.asset.findUnique({ where: { symbol: symbol.toUpperCase() } });
    if (!asset) throw new NotFoundException(`Unknown asset ${symbol}`);
    await this.prisma.watchlistItem.deleteMany({ where: { watchlistId, assetId: asset.id } });
    return { ok: true };
  }

  // ── notifications ──
  async listNotifications(userId: string, unreadOnly = false) {
    return this.prisma.notification.findMany({
      where: { userId, ...(unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markNotificationRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }

  async notify(userId: string, type: 'SYSTEM' | 'PRICE_ALERT' | 'BILLING' | 'SECURITY' | 'USAGE', title: string, body?: string) {
    return this.prisma.notification.create({ data: { userId, type, title, body } });
  }
}
