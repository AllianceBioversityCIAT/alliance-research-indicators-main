// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PiDigestScheduler } from '../../entities/pi-digest/delivery/pi-digest-scheduler.service';
import { LoggerUtil } from '../../shared/utils/logger.util';

/**
 * The only `@Cron` and startup hook of the PI digest (DD-12, P-1): it lives in
 * `CronModule`, which only the HTTP app imports. Every error is logged and
 * never thrown, so a failed tick or startup check cannot stop the app.
 */
@Injectable()
export class PiDigestCron implements OnApplicationBootstrap {
  private readonly logger: LoggerUtil = new LoggerUtil({
    name: PiDigestCron.name,
  });

  constructor(private readonly scheduler: PiDigestScheduler) {}

  @Cron('*/15 * * * *') // Every 15 minutes (DD-1)
  async tick(): Promise<void> {
    try {
      await this.scheduler.tick(new Date());
    } catch (error) {
      this.logger._error(`PI digest tick failed: ${this.detail(error)}`);
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.scheduler.onStartup(new Date());
    } catch (error) {
      this.logger._error(
        `PI digest startup check failed: ${this.detail(error)}`,
      );
    }
  }

  private detail(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
