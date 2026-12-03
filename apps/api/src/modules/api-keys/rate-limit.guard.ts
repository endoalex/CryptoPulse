import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ApiKeyContext } from '../../common/decorators/api-key-ctx.decorator';
import { UsageService } from '../usage/usage.service';

/** Per-minute rate limiting, then monthly quota reservation (atomic in Redis). */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly usage: UsageService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const ctx = req.apiKey as ApiKeyContext | undefined;
    if (!ctx) return true; // public/unauthenticated route

    const rate = await this.usage.checkRateLimit(ctx);
    res.setHeader('X-RateLimit-Limit', rate.limit);
    res.setHeader('X-RateLimit-Remaining', rate.remaining);
    res.setHeader('X-RateLimit-Reset', rate.resetSeconds);
    if (!rate.allowed) {
      res.setHeader('Retry-After', rate.resetSeconds);
      throw new HttpException(
        {
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: `Rate limit of ${rate.limit} requests/minute exceeded for the ${ctx.planSlug} plan.`,
            details: { limit: rate.limit, remaining: 0, retryAfterSeconds: rate.resetSeconds },
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const quota = await this.usage.reserveQuota(ctx);
    res.setHeader('X-Quota-Limit', quota.quota);
    res.setHeader('X-Quota-Remaining', quota.remaining);
    res.setHeader('X-Quota-Reset', quota.resetAt);
    if (!quota.allowed) {
      throw new HttpException(
        {
          error: {
            code: 'QUOTA_EXCEEDED',
            message: `Monthly quota of ${quota.quota} requests exhausted for the ${ctx.planSlug} plan.`,
            details: { quota: quota.quota, used: quota.used, resetsAt: quota.resetAt },
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
