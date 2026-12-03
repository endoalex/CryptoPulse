import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'staging', 'production').default('development'),
  PORT: Joi.number().port().default(4000),
  DATABASE_URL: Joi.string().required(),
  REDIS_URL: Joi.string().default('redis://127.0.0.1:6379'),
  REDIS_ENABLED: Joi.string().valid('true', 'false').default('true'),
  JWT_ACCESS_SECRET: Joi.string().min(16).default('dev-access-secret-change-me'),
  JWT_REFRESH_SECRET: Joi.string().min(16).default('dev-refresh-secret-change-me'),
  BINANCE_REST_BASE: Joi.string().uri().default('https://data-api.binance.vision'),
  BINANCE_WS_BASE: Joi.string().default('wss://data-stream.binance.vision'),
  API_KEY_PEPPER: Joi.string().min(8).default('dev-pepper-change-me'),
  WEB_BASE_URL: Joi.string().uri().default('http://localhost:3000'),
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),
}).unknown(true);
