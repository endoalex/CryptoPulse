import { execSync } from 'child_process';
import { join } from 'path';

/**
 * Prepares an isolated PostgreSQL database for the e2e suite: applies committed
 * migrations and seeds plans/roles. Nothing is stubbed — tests run against real
 * Postgres and Redis, and against the live Binance public endpoints where the
 * suite is marked as an integration test.
 */
export default async function globalSetup() {
  const cwd = join(__dirname, '..');
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL:
      process.env.DATABASE_URL_TEST ??
      'postgresql://cryptopulse:cryptopulse_dev@127.0.0.1:5432/cryptopulse_test?schema=public',
    ADMIN_EMAIL: 'admin@test.cryptopulse.local',
    ADMIN_PASSWORD: 'AdminPassword123',
  };
  execSync('npx prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  execSync('npx ts-node --transpile-only prisma/seed.ts', { cwd, env, stdio: 'pipe' });
}
