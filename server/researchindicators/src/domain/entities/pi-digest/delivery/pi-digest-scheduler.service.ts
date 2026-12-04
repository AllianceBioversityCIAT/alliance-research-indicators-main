// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { EnvAppConfigUtil } from '../../../shared/utils/env-app-config.util';
import { LoggerUtil } from '../../../shared/utils/logger.util';
import {
  parsePiDigestConfig,
  PiDigestConfigError,
  PiDigestConfigResult,
} from './config/pi-digest-config.parser';
import { PiDigestEnvironmentEnum } from './enum/pi-digest-delivery.enum';
import { PiDigestDeliveryService } from './pi-digest-delivery.service';
import { PiDigestRunRepository } from './repositories/pi-digest-run.repository';
import {
  cycleWindowStart,
  isOutsideLateWindow,
  latestPastSlot,
  resolveDueSlot,
  wouldHaveRun,
} from './schedule/pi-digest-slot';

/**
 * A `RUNNING` run older than this at startup is closed as `INTERRUPTED`. The
 * worst legitimate run is about 2 h 32 min (304 PIs x the 30 s send timeout),
 * so 4 h cannot sweep a live run (design §5.3 step 1, S-8, F-2).
 */
const INTERRUPTED_AFTER_MS = 4 * 60 * 60 * 1000;

/**
 * The tick and the startup check of the PI digest (design §5.2, §5.3). A thin
 * orchestrator: the slot arithmetic, the config parsing, the claim and the run
 * live in their own units. It holds no `@Cron` and no startup hook; those live
 * in `PiDigestCron` (DD-12, P-16).
 */
@Injectable()
export class PiDigestScheduler {
  private readonly logger = new LoggerUtil({ name: PiDigestScheduler.name });

  constructor(
    private readonly appConfig: AppConfig,
    private readonly envConfig: EnvAppConfigUtil,
    private readonly runs: PiDigestRunRepository,
    private readonly delivery: PiDigestDeliveryService,
  ) {}

  /** Design §5.2. `now` is the instant of the tick. */
  async tick(now: Date): Promise<void> {
    const result = await this.readConfig();
    if (!('config' in result)) {
      if (!result.disabled) this.logConfigErrors(result.errors);
      return;
    }
    const config = result.config;
    if (config.timezoneFallback) {
      this.logger._warn(
        'pi-digest timezone is missing or invalid in date-format; using UTC',
      );
    }

    const slot = resolveDueSlot(now, config);
    if (!slot) return;

    const environment = this.environment();
    const windowStart = cycleWindowStart(
      slot,
      config.frequency,
      config.timezone,
    );
    if (await this.runs.existsStartedSince(windowStart, environment)) return;

    const run = await this.runs.claim(slot, environment, config, now);
    if (!run) return;

    await this.delivery.run(run, config);
  }

  /** Design §5.3. Closes interrupted runs, then warns once about a skipped slot. */
  async onStartup(now: Date): Promise<void> {
    const environment = this.environment();

    const swept = await this.runs.sweepInterrupted(
      environment,
      new Date(now.getTime() - INTERRUPTED_AFTER_MS),
      now,
    );
    if (swept > 0) {
      this.logger._log(
        `pi-digest closed ${swept} run(s) as INTERRUPTED env=${environment}`,
      );
    }

    const result = await this.readConfig();
    if (!('config' in result)) return;
    const config = result.config;

    const slot = latestPastSlot(now, config);
    if (!slot || !isOutsideLateWindow(slot, now, config.timezone)) return;

    const runsSince = await this.runs.existsStartedSince(
      cycleWindowStart(slot, config.frequency, config.timezone),
      environment,
    );
    const enabledSince = await this.envConfig.PI_DIGEST_ENABLED_UPDATED_AT();
    // No enabled row or no timestamp: nothing says the slot was ever armed.
    if (!enabledSince || !wouldHaveRun(slot, enabledSince, runsSince)) return;

    this.logger._warn(
      `pi-digest slot ${slot.toISOString()} was skipped: no run started for it ` +
        `and it is outside its late window (env=${environment})`,
    );
  }

  /** `ARI_IS_PRODUCTION === true` is PROD; anything else is TEST (DD-15). */
  private environment(): PiDigestEnvironmentEnum {
    return this.appConfig.ARI_IS_PRODUCTION === true
      ? PiDigestEnvironmentEnum.PROD
      : PiDigestEnvironmentEnum.TEST;
  }

  private async readConfig(): Promise<PiDigestConfigResult> {
    const [enabled, frequency, sendDay, sendTime, testToEmail, timezone] =
      await Promise.all([
        this.envConfig.PI_DIGEST_ENABLED(),
        this.envConfig.PI_DIGEST_FREQUENCY(),
        this.envConfig.PI_DIGEST_SEND_DAY(),
        this.envConfig.PI_DIGEST_SEND_TIME(),
        this.envConfig.PI_DIGEST_TEST_TO_EMAIL(),
        this.envConfig.DATE_FORMAT_TIMEZONE(),
      ]);
    return parsePiDigestConfig({
      enabled,
      frequency,
      sendDay,
      sendTime,
      testToEmail,
      timezone,
    });
  }

  /** One error per tick naming every rejected key and its value (R-PDS-001). */
  private logConfigErrors(errors: PiDigestConfigError[]): void {
    const detail = errors
      .map((e) => `${e.key}=${e.value === null ? 'missing' : `'${e.value}'`}`)
      .join(', ');
    this.logger._error(
      `pi-digest is not running: invalid configuration (${detail})`,
    );
  }
}
