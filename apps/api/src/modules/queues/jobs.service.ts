import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueOptions } from 'bullmq';
import { JOB_NAMES, QUEUE_NAMES, QueueName } from './queue.constants';

/**
 * BullMQ producer.
 *
 * All collection runs on schedules owned by the queue, never on page requests.
 * Every recurring job uses a stable jobId so overlapping enqueues are deduplicated
 * and a single distributed worker executes each schedule tick.
 */
@Injectable()
export class JobsService implements OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private readonly queues = new Map<QueueName, Queue>();
  private readonly connection: QueueOptions['connection'];

  constructor(private readonly config: ConfigService) {
    const url = new URL(config.get<string>('redis.url')!);
    this.connection = { host: url.hostname, port: Number(url.port || 6379), maxRetriesPerRequest: null };
  }

  queue(name: QueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, { connection: this.connection, defaultJobOptions: defaultJobOptions() });
      this.queues.set(name, queue);
    }
    return queue;
  }

  async enqueue(name: QueueName, jobName: string, data: Record<string, unknown> = {}, jobId?: string) {
    return this.queue(name).add(jobName, data, jobId ? { jobId } : {});
  }

  /** Registers repeatable schedules. Safe to call from several processes. */
  async registerRepeatables() {
    const schedules: Array<{ queue: QueueName; job: string; every: number; data?: Record<string, unknown> }> = [
      { queue: QUEUE_NAMES.market, job: JOB_NAMES.syncTickers, every: 30_000 },
      { queue: QUEUE_NAMES.market, job: JOB_NAMES.syncExchangeInfo, every: 6 * 3600_000 },
      { queue: QUEUE_NAMES.snapshots, job: JOB_NAMES.snapshotPrices, every: 60_000 },
      { queue: QUEUE_NAMES.analytics, job: JOB_NAMES.computeTrending, every: 5 * 60_000 },
      { queue: QUEUE_NAMES.analytics, job: JOB_NAMES.aggregateUsage, every: 10 * 60_000 },
      { queue: QUEUE_NAMES.market, job: JOB_NAMES.providerHealthCheck, every: 60_000 },
      { queue: QUEUE_NAMES.maintenance, job: JOB_NAMES.cleanupRetention, every: 24 * 3600_000 },
      { queue: QUEUE_NAMES.billing, job: JOB_NAMES.expireSubscriptions, every: 3600_000 },
    ];

    for (const schedule of schedules) {
      await this.queue(schedule.queue).add(schedule.job, schedule.data ?? {}, {
        ...defaultJobOptions(),
        repeat: { every: schedule.every },
        jobId: `repeat:${schedule.job}`,
      });
    }
    this.logger.log(`Registered ${schedules.length} recurring collection schedules`);
  }

  async stats() {
    const out: Record<string, unknown> = {};
    for (const name of Object.values(QUEUE_NAMES)) {
      const queue = this.queue(name);
      const counts = await queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed').catch(() => null);
      out[name] = counts ?? { unavailable: true };
    }
    return out;
  }

  async failedJobs(queueName: QueueName, limit = 20) {
    const jobs = await this.queue(queueName).getFailed(0, limit).catch(() => []);
    return jobs.map((j) => ({
      id: j.id,
      name: j.name,
      failedReason: j.failedReason,
      attemptsMade: j.attemptsMade,
      timestamp: j.timestamp,
    }));
  }

  async onModuleDestroy() {
    await Promise.all([...this.queues.values()].map((q) => q.close().catch(() => undefined)));
  }
}

export function defaultJobOptions() {
  return {
    attempts: 4,
    backoff: { type: 'exponential' as const, delay: 2000 },
    removeOnComplete: { age: 3600, count: 500 },
    removeOnFail: { age: 7 * 24 * 3600, count: 1000 },
  };
}
