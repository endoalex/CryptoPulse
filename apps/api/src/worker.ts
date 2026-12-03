import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Job, Worker } from 'bullmq';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { MarketIngestionService } from './modules/market/market-ingestion.service';
import { ProviderHealthService } from './modules/providers/provider-health.service';
import { JobsService } from './modules/queues/jobs.service';
import { JOB_NAMES, QUEUE_NAMES } from './modules/queues/queue.constants';

/**
 * Collection worker.
 *
 * Runs independently of the API process so that ingestion load never affects
 * request latency. Each queue gets its own concurrency and a failed job is retried
 * with exponential backoff; a provider failure only fails its own job.
 */
async function bootstrap() {
  const logger = new Logger('Worker');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  const config = app.get(ConfigService);
  const ingestion = app.get(MarketIngestionService);
  const health = app.get(ProviderHealthService);
  const jobs = app.get(JobsService);

  const url = new URL(config.get<string>('redis.url')!);
  const connection = { host: url.hostname, port: Number(url.port || 6379), maxRetriesPerRequest: null };

  const handlers: Record<string, (data: Record<string, unknown>) => Promise<unknown>> = {
    [JOB_NAMES.syncExchangeInfo]: () => ingestion.syncExchangeInfo(),
    [JOB_NAMES.syncTickers]: () => ingestion.syncTickers(),
    [JOB_NAMES.syncCandles]: (data) =>
      ingestion.syncCandles(String(data.symbol), (data.interval as never) ?? '1h', Number(data.limit ?? 500)),
    [JOB_NAMES.snapshotPrices]: () => ingestion.snapshotPrices(Number(process.env.SNAPSHOT_TOP_N ?? 100)),
    [JOB_NAMES.computeTrending]: () => ingestion.computeTrending(),
    [JOB_NAMES.cleanupRetention]: () => ingestion.runRetention(),
    [JOB_NAMES.providerHealthCheck]: () => health.check(),
    [JOB_NAMES.syncOrderBook]: (data) => ingestion.syncOrderBook(String(data.symbol)),
    [JOB_NAMES.syncRecentTrades]: (data) => ingestion.syncRecentTrades(String(data.symbol)),
  };

  const workers = Object.values(QUEUE_NAMES).map(
    (queueName) =>
      new Worker(
        queueName,
        async (job: Job) => {
          const handler = handlers[job.name];
          if (!handler) {
            logger.warn(`No handler for job ${job.name} on queue ${queueName}`);
            return { skipped: true };
          }
          const started = Date.now();
          try {
            const result = await handler(job.data ?? {});
            logger.log(`${queueName}/${job.name} ok in ${Date.now() - started}ms`);
            return result;
          } catch (err) {
            logger.error(`${queueName}/${job.name} failed: ${(err as Error).message}`);
            throw err;
          }
        },
        { connection, concurrency: queueName === QUEUE_NAMES.market ? 2 : 1, limiter: { max: 30, duration: 60_000 } },
      ),
  );

  workers.forEach((w) =>
    w.on('failed', (job, err) => logger.warn(`Job ${job?.name} failed (attempt ${job?.attemptsMade}): ${err.message}`)),
  );

  if (process.env.RUN_SCHEDULER !== 'false') {
    await jobs.registerRepeatables();
    logger.log('Scheduler active in worker process');
  }

  logger.log(`CryptoPulse worker started with ${workers.length} queues`);

  const shutdown = async (signal: string) => {
    logger.log(`${signal} received, draining workers...`);
    await Promise.all(workers.map((w) => w.close()));
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Worker bootstrap failed', err);
  process.exit(1);
});
