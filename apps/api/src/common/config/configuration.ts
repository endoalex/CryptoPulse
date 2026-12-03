export interface AppConfig {
  env: string;
  port: number;
  apiPrefix: string;
  corsOrigins: string[];
  jwt: { accessSecret: string; refreshSecret: string; accessTtl: string; refreshTtl: string };
  binance: {
    restBase: string;
    wsBase: string;
    restFallbacks: string[];
    timeoutMs: number;
    maxRetries: number;
    rateLimitPerMinute: number;
    topPairsLimit: number;
  };
  redis: { url: string; enabled: boolean };
  web: { baseUrl: string };
  mail: { from: string; smtpUrl?: string; driver: string };
  stripe: { secretKey?: string; webhookSecret?: string; priceIds: Record<string, string>; enabled: boolean };
  google: { clientId?: string; clientSecret?: string; callbackUrl: string; enabled: boolean };
  security: { bcryptRounds: number; apiKeyPepper: string };
  seedDemoData: boolean;
}

const num = (v: string | undefined, d: number) => (v === undefined || v === '' ? d : Number(v));
const bool = (v: string | undefined, d = false) => (v === undefined ? d : v === 'true' || v === '1');

export default (): AppConfig => ({
  env: process.env.NODE_ENV ?? 'development',
  port: num(process.env.PORT, 4000),
  apiPrefix: process.env.API_PREFIX ?? 'api',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim()),
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-me',
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-change-me',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL ?? '30d',
  },
  binance: {
    restBase: process.env.BINANCE_REST_BASE ?? 'https://data-api.binance.vision',
    wsBase: process.env.BINANCE_WS_BASE ?? 'wss://data-stream.binance.vision',
    restFallbacks: (process.env.BINANCE_REST_FALLBACKS ?? 'https://api.binance.com')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    timeoutMs: num(process.env.BINANCE_TIMEOUT_MS, 10000),
    maxRetries: num(process.env.BINANCE_MAX_RETRIES, 3),
    rateLimitPerMinute: num(process.env.BINANCE_RATE_LIMIT_PER_MINUTE, 1200),
    topPairsLimit: num(process.env.BINANCE_TOP_PAIRS_LIMIT, 300),
  },
  redis: { url: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379', enabled: bool(process.env.REDIS_ENABLED, true) },
  web: { baseUrl: process.env.WEB_BASE_URL ?? 'http://localhost:3000' },
  mail: {
    from: process.env.MAIL_FROM ?? 'CryptoPulse <no-reply@cryptopulse.local>',
    smtpUrl: process.env.SMTP_URL,
    driver: process.env.MAIL_DRIVER ?? (process.env.SMTP_URL ? 'smtp' : 'console'),
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    priceIds: {
      starter_monthly: process.env.STRIPE_PRICE_STARTER_MONTHLY ?? '',
      pro_monthly: process.env.STRIPE_PRICE_PRO_MONTHLY ?? '',
      business_monthly: process.env.STRIPE_PRICE_BUSINESS_MONTHLY ?? '',
    },
    enabled: Boolean(process.env.STRIPE_SECRET_KEY),
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackUrl: process.env.GOOGLE_CALLBACK_URL ?? 'http://localhost:4000/api/auth/google/callback',
    enabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  },
  security: {
    bcryptRounds: num(process.env.BCRYPT_ROUNDS, 10),
    apiKeyPepper: process.env.API_KEY_PEPPER ?? 'dev-pepper-change-me',
  },
  seedDemoData: bool(process.env.SEED_DEMO_DATA, false),
});
