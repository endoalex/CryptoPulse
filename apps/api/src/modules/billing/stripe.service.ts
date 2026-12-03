import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

/**
 * Thin Stripe wrapper.
 *
 * When STRIPE_SECRET_KEY is absent the service reports `enabled=false` and every
 * mutating call throws 503 with an actionable message. Nothing is simulated:
 * CryptoPulse never marks a subscription paid without a verified provider event.
 */
@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  private client: Stripe | null = null;
  readonly enabled: boolean;

  constructor(private readonly config: ConfigService) {
    const secret = config.get<string>('stripe.secretKey');
    this.enabled = Boolean(secret);
    if (secret) {
      this.client = new Stripe(secret, { apiVersion: '2024-12-18.acacia' as Stripe.LatestApiVersion });
      this.logger.log('Stripe integration enabled');
    } else {
      this.logger.warn('Stripe not configured: checkout endpoints return 503 until STRIPE_SECRET_KEY is set');
    }
  }

  private require(): Stripe {
    if (!this.client) {
      throw new ServiceUnavailableException({
        code: 'PAYMENTS_NOT_CONFIGURED',
        message:
          'Payments are not configured on this deployment. Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and the price IDs to enable checkout.',
      });
    }
    return this.client;
  }

  get isEnabled() {
    return this.enabled;
  }

  async createCheckoutSession(params: {
    customerEmail: string;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
    metadata: Record<string, string>;
    mode?: 'subscription' | 'payment';
  }): Promise<Stripe.Checkout.Session> {
    const stripe = this.require();
    return stripe.checkout.sessions.create({
      mode: params.mode ?? 'subscription',
      customer_email: params.customerEmail,
      line_items: [{ price: params.priceId, quantity: 1 }],
      success_url: params.successUrl,
      cancel_url: params.cancelUrl,
      metadata: params.metadata,
      subscription_data: { metadata: params.metadata },
      allow_promotion_codes: true,
      client_reference_id: params.metadata.userId,
    });
  }

  async cancelAtPeriodEnd(subscriptionId: string, cancel: boolean) {
    const stripe = this.require();
    return cancel
      ? stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true })
      : stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: false });
  }

  constructEvent(rawBody: Buffer, signature: string): Stripe.Event {
    const stripe = this.require();
    const secret = this.config.get<string>('stripe.webhookSecret');
    if (!secret) {
      throw new ServiceUnavailableException({
        code: 'PAYMENTS_NOT_CONFIGURED',
        message: 'STRIPE_WEBHOOK_SECRET is not configured, so webhook signatures cannot be verified.',
      });
    }
    return stripe.webhooks.constructEvent(rawBody, signature, secret);
  }
}
