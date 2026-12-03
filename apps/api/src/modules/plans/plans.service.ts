import { Injectable, NotFoundException } from '@nestjs/common';
import { ApiPlan, PlanTier, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<ApiPlan[]> {
    return this.prisma.apiPlan.findMany({
      where: { isActive: true, isPublic: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async bySlug(slug: string): Promise<ApiPlan> {
    const plan = await this.prisma.apiPlan.findUnique({ where: { slug } });
    if (!plan || !plan.isActive) throw new NotFoundException(`Plan "${slug}" not found`);
    return plan;
  }

  async freePlan(): Promise<ApiPlan> {
    return this.bySlug('free');
  }

  /** Resolves the plan actually in force for a user (subscription, else FREE). */
  async effectivePlanForUser(userId: string): Promise<{ plan: ApiPlan; subscriptionId: string | null }> {
    const subscription = await this.prisma.subscription.findFirst({
      where: {
        userId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
        currentPeriodEnd: { gt: new Date() },
      },
      include: { plan: true },
      orderBy: { plan: { sortOrder: 'desc' } },
    });
    if (subscription?.plan) return { plan: subscription.plan, subscriptionId: subscription.id };
    return { plan: await this.freePlan(), subscriptionId: null };
  }

  async upsertFromConfig(): Promise<void> {
    // Plans live in PostgreSQL; the seed script owns their commercial values.
  }

  tierLabel(tier: PlanTier): string {
    return tier.charAt(0) + tier.slice(1).toLowerCase();
  }
}
