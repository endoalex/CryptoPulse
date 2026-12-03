import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ApiKeysService } from './api-keys.service';

/**
 * Authenticates public API requests with an API key.
 *
 * Accepted transports: `X-API-Key: <key>` or `Authorization: Bearer <key>`.
 * Keys are compared by SHA-256 hash; the plaintext secret is never stored or logged.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly apiKeys: ApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header = req.headers['x-api-key'];
    const auth = req.headers['authorization'];
    let raw: string | undefined;
    if (typeof header === 'string' && header.trim()) raw = header.trim();
    else if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) raw = auth.slice(7).trim();

    if (!raw) {
      throw new UnauthorizedException({
        code: 'API_KEY_MISSING',
        message: 'Provide an API key via the X-API-Key header or Authorization: Bearer <key>.',
      });
    }

    const result = await this.apiKeys.authenticate(raw);
    if ('error' in result) {
      throw new UnauthorizedException({
        code: result.error,
        message:
          result.error === 'INVALID_API_KEY'
            ? 'The API key is not valid.'
            : result.error === 'API_KEY_REVOKED'
              ? 'This API key has been revoked.'
              : result.error === 'API_KEY_EXPIRED'
                ? 'This API key has expired.'
                : 'The account linked to this key is not active.',
      });
    }

    req.apiKey = result.context;
    req.apiKeyUser = result.user;
    return true;
  }
}
