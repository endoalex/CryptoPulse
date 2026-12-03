process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL_TEST ??
  'postgresql://cryptopulse:cryptopulse_dev@127.0.0.1:5432/cryptopulse_test?schema=public';
process.env.REDIS_URL = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
process.env.REDIS_ENABLED = 'true';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-0123456789';
process.env.API_KEY_PEPPER = 'test-pepper-0123456789';
process.env.BINANCE_REST_BASE = process.env.BINANCE_REST_BASE ?? 'https://data-api.binance.vision';
process.env.BINANCE_WS_BASE = process.env.BINANCE_WS_BASE ?? 'wss://data-stream.binance.vision';
process.env.BINANCE_REST_FALLBACKS = process.env.BINANCE_REST_FALLBACKS ?? 'https://api.binance.com';
process.env.WEB_BASE_URL = 'http://localhost:3000';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.RUN_SCHEDULER = 'false';
process.env.MAIL_DRIVER = 'console';
process.env.BCRYPT_ROUNDS = '4';
