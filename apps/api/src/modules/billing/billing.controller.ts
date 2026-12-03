import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { BillingService } from './billing.service';
import { StripeService } from './stripe.service';

class CheckoutDto {
  @IsString() plan!: string;
  @IsOptional() @IsIn(['monthly', 'yearly']) interval?: 'monthly' | 'yearly';
}

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly stripe: StripeService,
  ) {}

  @Public()
  @Get('status')
  status() {
    return {
      provider: 'stripe',
      enabled: this.stripe.isEnabled,
      message: this.stripe.isEnabled
        ? 'Stripe is configured.'
        : 'Payments are not configured. Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and price IDs to activate checkout.',
    };
  }

  @ApiBearerAuth()
  @Get('subscription')
  subscription(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.currentSubscription(user.id);
  }

  @ApiBearerAuth()
  @Post('checkout')
  checkout(@CurrentUser() user: AuthenticatedUser, @Body() dto: CheckoutDto) {
    return this.billing.checkout(user.id, dto.plan, dto.interval ?? 'monthly');
  }

  @ApiBearerAuth()
  @Post('cancel')
  cancel(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.cancel(user.id);
  }

  @ApiBearerAuth()
  @Post('resume')
  resume(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.resume(user.id);
  }

  @ApiBearerAuth()
  @Get('invoices')
  invoices(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.listInvoices(user.id);
  }

  @ApiBearerAuth()
  @Get('payments')
  payments(@CurrentUser() user: AuthenticatedUser) {
    return this.billing.listPayments(user.id);
  }

  /**
   * Stripe webhook. Signature is verified against the raw request body; the
   * endpoint is public because Stripe cannot present a session.
   */
  @Public()
  @Post('webhook')
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Res() res: Response) {
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string') {
      return res.status(400).json({ error: { code: 'SIGNATURE_MISSING', message: 'Missing stripe-signature header' } });
    }
    let event;
    try {
      event = this.stripe.constructEvent(req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {})), signature);
    } catch (err) {
      return res.status(400).json({
        error: { code: 'SIGNATURE_INVALID', message: `Webhook signature verification failed: ${(err as Error).message}` },
      });
    }
    const result = await this.billing.handleStripeEvent(event);
    return res.status(200).json({ received: true, ...result });
  }
}
