import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { randomUUID } from 'crypto';
import { Logger } from '@nestjs/common';

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    req.requestId = req.headers['x-request-id'] ?? randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    const started = Date.now();
    return next.handle().pipe(
      tap(() => {
        const ms = Date.now() - started;
        // Structured log line (JSON) for ingestion by a log shipper.
        this.logger.log(
          JSON.stringify({
            requestId: req.requestId,
            method: req.method,
            path: req.originalUrl ?? req.url,
            status: res.statusCode,
            ms,
            userId: req.user?.id,
            apiKeyId: req.apiKey?.apiKeyId,
          }),
        );
      }),
    );
  }
}
