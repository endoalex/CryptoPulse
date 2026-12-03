import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobsService } from './jobs.service';

/**
 * Bootstraps collection schedules when this process is the designated scheduler
 * (API in single-node deployments, or the worker container via RUN_SCHEDULER).
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    private readonly jobs: JobsService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    const enabled = process.env.RUN_SCHEDULER !== 'false';
    if (!enabled) {
      this.logger.log('Scheduler disabled in this process (RUN_SCHEDULER=false)');
      return;
    }
    try {
      await this.jobs.registerRepeatables();
    } catch (err) {
      this.logger.error(`Could not register collection schedules: ${(err as Error).message}`);
    }
  }
}
