import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvoiceStatus, PaymentStatus, Prisma, SubscriptionStatus } from '@prisma/client';
import Stripe from 'stripe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PlansService } from '../plans/plans.service';
import { StripeService } from './stripe.service';

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlansService,
    private readonly stripe: StripeService,
    private readonly config: ConfigService,
  ) {}

  async listInvoices(userId: string) {
    return this.prisma.invoice.findMany({
      where: { userId },
      orderBy: { issuedAt: 'desc' },
      take: 50,
    });
  }

  async listPayments(userId: string) {
    return this.prisma.payment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async currentSubscription(userId: string) {
    return this.prisma.subscription.findFirst({
      where: { userId, status: { in: ['ACTIVE', 'TRIALING', 'PAST_DUE'] } },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async checkout(userId: string, planSlug: string, interval: 'monthly' | 'yearly' = 'monthly') {
    const plan = await this.plans.bySlug(planSlug);
    if (plan.tier === 'FREE') throw new BadRequestException('The FREE plan does not require checkout');
    if (plan.tier === 'ENTERPRISE') {
      throw new BadRequestException({
        code: 'ENTERPRISE_CONTACT_SALES',
        message: 'Enterprise plans are negotiated individually. Contact sales to provision custom quotas.',
      });
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const priceId = this.config.get<Record<string, string>>('stripe.priceIds')?.[`${planSlug}_${interval}`];
    if (!priceId) {
      throw new BadRequestException({
        code: 'PRICE_NOT_CONFIGURED',
        message: `No Stripe price configured for ${planSlug}/${interval}. Set STRIPE_PRICE_${planSlug.toUpperCase()}_${interval.toUpperCase()} and keep the plan row in sync.`,
      });
    }

    const web = this.config.get<string>('web.baseUrl');
    const session = await this.stripe.createCheckoutSession({
      customerEmail: user.email,
      priceId,
      successUrl: `${web}/dashboard/billing?checkout=success`,
      cancelUrl: `${web}/pricing?checkout=cancelled`,
      metadata: { userId, planSlug, interval },
    });
    return { url: session.url, id: session.id, provider: 'stripe' };
  }

  /** Cancels at period end; access continues until currentPeriodEnd. */
  async cancel(userId: string) {
    const subscription = await this.currentSubscription(userId);
    if (!subscription) throw new NotFoundException('No active subscription');
    if (subscription.provider === 'stripe' && subscription.providerSubscriptionId) {
      await this.stripe.cancelAtPeriodEnd(subscription.providerSubscriptionId, true);
    }
    return this.prisma.subscription.update({
      where: { id: subscription.id },
      data: { cancelAtPeriodEnd: true, canceledAt: new Date() },
    });
  }

  async resume(userId: string) {
    const subscription = await this.currentSubscription(userId);
    if (!subscription) throw new NotFoundException('No active subscription');
    if (subscription.provider === 'stripe' && subscription.providerSubscriptionId) {
      await this.stripe.cancelAtPeriodEnd(subscription.providerSubscriptionId, false);
    }
    return this.prisma.subscription.update({
      where: { id: subscription.id },
      data: { cancelAtPeriodEnd: false, canceledAt: null },
    });
  }

  /**
   * Idempotent webhook processing.
   *
   * The (provider, eventId) pair is unique, so a redelivered event is a no-op.
   * Only verified Stripe events can change a subscription; the frontend is never
   * trusted for payment state.
   */
  async handleStripeEvent(event: Stripe.Event): Promise<{ processed: boolean; reason?: string }> {
    const existing = await this.prisma.webhookEvent.findUnique({
      where: { provider_eventId: { provider: 'stripe', eventId: event.id } },
    });
    if (existing?.processedAt) return { processed: false, reason: 'duplicate' };

    const record =
      existing ??
      (await this.prisma.webhookEvent.create({
        data: {
          provider: 'stripe',
          eventId: event.id,
          eventType: event.type,
          payload: event as unknown as Prisma.InputJsonValue,
        },
      }));

    try {
      switch (event.type) {
        case 'checkout.session.completed': {
          const session = event.data.object as Stripe.Checkout.Session;
          await this.activateFromCheckout(session);
          break;
        }
        case 'customer.subscription.updated': {
          const sub = event.data.object as Stripe.Subscription;
          await this.syncSubscription(sub);
          break;
        }
        case 'customer.subscription.deleted': {
          const sub = event.data.object as Stripe.Subscription;
          await this.prisma.subscription.updateMany({
            where: { providerSubscriptionId: sub.id },
            data: { status: SubscriptionStatus.CANCELED, canceledAt: new Date() },
          });
          break;
        }
        case 'invoice.payment_succeeded': {
          const invoice = event.data.object as Stripe.Invoice;
          await this.recordInvoice(invoice, InvoiceStatus.PAID);
          break;
        }
        case 'invoice.payment_failed': {
          const invoice = event.data.object as Stripe.Invoice;
          await this.recordInvoice(invoice, InvoiceStatus.OPEN);
          await this.prisma.subscription.updateMany({
            where: { providerSubscriptionId: String(invoice.subscription ?? '') },
            data: { status: SubscriptionStatus.PAST_DUE },
          });
          break;
        }
        default:
          this.logger.debug(`Ignoring Stripe event ${event.type}`);
      }
      await this.prisma.webhookEvent.update({
        where: { id: record.id },
        data: { processedAt: new Date() },
      });
      return { processed: true };
    } catch (err) {
      await this.prisma.webhookEvent.update({
        where: { id: record.id },
        data: { error: (err as Error).message.slice(0, 500) },
      });
      throw err;
    }
  }

  private async activateFromCheckout(session: Stripe.Checkout.Session) {
    const userId = session.metadata?.userId ?? session.client_reference_id;
    const planSlug = session.metadata?.planSlug;
    if (!userId || !planSlug) {
      this.logger.warn(`Checkout session ${session.id} is missing metadata; ignoring`);
      return;
    }
    const plan = await this.plans.bySlug(planSlug);
    const periodEnd = new Date(Date.now() + 30 * 86_400_000);
    await this.prisma.subscription.upsert({
      where: { providerSubscriptionId: String(session.subscription ?? session.id) },
      create: {
        userId,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        provider: 'stripe',
        providerSubscriptionId: String(session.subscription ?? session.id),
        currentPeriodEnd: periodEnd,
      },
      update: { status: SubscriptionStatus.ACTIVE, planId: plan.id, currentPeriodEnd: periodEnd },
    });
    if (session.amount_total) {
      await this.prisma.payment.create({
        data: {
          userId,
          amount: new Prisma.Decimal(session.amount_total / 100),
          currency: (session.currency ?? 'usd').toUpperCase(),
          status: PaymentStatus.SUCCEEDED,
          provider: 'stripe',
          providerPaymentId: session.payment_intent ? String(session.payment_intent) : session.id,
        },
      });
    }
    await this.prisma.notification.create({
      data: { userId, type: 'BILLING', title: `Subscription active: ${plan.name}`, body: 'Your API plan is now active.' },
    });
  }

  private async syncSubscription(sub: Stripe.Subscription) {
    const planSlug = sub.metadata?.planSlug;
    const plan = planSlug ? await this.plans.bySlug(planSlug).catch(() => null) : null;
    const status = mapStripeStatus(sub.status);
    await this.prisma.subscription.updateMany({
      where: { providerSubscriptionId: sub.id },
      data: {
        status,
        ...(plan ? { planId: plan.id } : {}),
        currentPeriodEnd: new Date(sub.current_period_end * 1000),
        cancelAtPeriodEnd: sub.cancel_at_period_end,
      },
    });
  }

  private async recordInvoice(invoice: Stripe.Invoice, status: InvoiceStatus) {
    const userId = await this.userIdForInvoice(invoice);
    if (!userId) return;
    await this.prisma.invoice.upsert({
      where: { number: invoice.number ?? invoice.id },
      create: {
        number: invoice.number ?? invoice.id,
        userId,
        amount: new Prisma.Decimal((invoice.amount_due ?? 0) / 100),
        currency: (invoice.currency ?? 'usd').toUpperCase(),
        status,
        periodStart: new Date((invoice.period_start ?? 0) * 1000),
        periodEnd: new Date((invoice.period_end ?? 0) * 1000),
        paidAt: status === InvoiceStatus.PAID ? new Date() : null,
        lineItems: (invoice.lines?.data ?? []) as unknown as Prisma.InputJsonValue,
      },
      update: { status, paidAt: status === InvoiceStatus.PAID ? new Date() : null },
    });
  }

  private async userIdForInvoice(invoice: Stripe.Invoice): Promise<string | null> {
    const subscriptionId = String(invoice.subscription ?? '');
    if (!subscriptionId) return null;
    const subscription = await this.prisma.subscription.findFirst({
      where: { providerSubscriptionId: subscriptionId },
    });
    return subscription?.userId ?? null;
  }
}

function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case 'active':
      return SubscriptionStatus.ACTIVE;
    case 'trialing':
      return SubscriptionStatus.TRIALING;
    case 'past_due':
    case 'unpaid':
      return SubscriptionStatus.PAST_DUE;
    case 'canceled':
      return SubscriptionStatus.CANCELED;
    case 'incomplete':
    case 'incomplete_expired':
      return SubscriptionStatus.INCOMPLETE;
    default:
      return SubscriptionStatus.EXPIRED;
  }
}
