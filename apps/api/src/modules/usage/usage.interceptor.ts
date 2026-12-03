import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { ApiKeyContext } from '../../common/decorators/api-key-ctx.decorator';
import { UsageService } from './usage.service';

/** Records API usage after the response is produced (billable only on success). */
@Injectable()
export class UsageInterceptor implements NestInterceptor {
  constructor(private readonly usage: UsageService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const ctx = req.apiKey as ApiKeyContext | undefined;
    if (!ctx) return next.handle();
    const started = Date.now();
    const record = (statusCode: number) =>
      this.usage
        .record({
          apiKeyId: ctx.apiKeyId,
          userId: ctx.userId,
          endpoint: req.route?.path ? `${req.baseUrl ?? ''}${req.route.path}` : req.path,
          method: req.method,
          statusCode,
          latencyMs: Date.now() - started,
          ip: req.ip,
          userAgent: req.headers['user-agent'],
          requestId: req.requestId,
        })
        .catch(() => undefined);

    return next.handle().pipe(
      tap({
        next: () => void record(res.statusCode),
        error: () => void record(res.statusCode >= 400 ? res.statusCode : 500),
      }),
    );
  }
}
