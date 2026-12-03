import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface ApiKeyContext {
  apiKeyId: string;
  userId: string;
  planSlug: string;
  planId: string;
  rateLimitPerMinute: number;
  monthlyQuota: number;
  historicalDays: number;
  allowWebsocket: boolean;
  allowAdvancedStats: boolean;
  keyPrefix: string;
}

export const ApiKeyCtx = createParamDecorator((_data: unknown, ctx: ExecutionContext): ApiKeyContext => {
  const req = ctx.switchToHttp().getRequest();
  return req.apiKey;
});
