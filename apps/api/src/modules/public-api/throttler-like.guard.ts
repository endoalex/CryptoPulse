import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { RedisService } from '../../common/redis/redis.service';

/** Simple IP-based limiter for first-party (non-keyed) web endpoints. */
@Injectable()
export class ThrottlerLikeGuard implements CanActivate {
  constructor(private readonly redis: RedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const ip = (req.ip ?? 'unknown').replace(/:/g, '_');
    const bucket = Math.floor(Date.now() / 60_000);
    const { count } = await this.redis.incrWithTtl(`cp:web:rl:${ip}:${bucket}`, 60);
    res.setHeader('X-RateLimit-Limit', 600);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, 600 - count));
    if (count > 600) {
      throw new HttpException(
        { error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests from this address.' } },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
