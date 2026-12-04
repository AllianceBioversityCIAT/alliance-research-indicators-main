// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { LoggerUtil } from '../../../shared/utils/logger.util';
import { AppConfig } from '../../../shared/utils/app-config.util';
import { EnvAppConfigUtil } from '../../../shared/utils/env-app-config.util';
import { PiDigestEnvironmentEnum } from './enum/pi-digest-delivery.enum';
import { PiDigestScheduler } from './pi-digest-scheduler.service';
import { PiDigestDeliveryService } from './pi-digest-delivery.service';
import {
  PiDigestRunRecord,
  PiDigestRunRepository,
} from './repositories/pi-digest-run.repository';

const HOUR_MS = 60 * 60 * 1000;

type Read = { value: string | null; found: boolean };
const present = (value: string): Read => ({ value, found: true });
const missing: Read = { value: null, found: false };

/** Weekly, MONDAY, 08:00 Europe/Paris, enabled: the on-time scenario's settings. */
const baseRaw = () => ({
  enabled: present('true'),
  frequency: present('weekly'),
  sendDay: present('MONDAY'),
  sendTime: present('08:00'),
  testToEmail: present('qa@example.org'),
  timezone: 'Europe/Paris' as string | null,
});

// Monday 2026-12-07 08:00 Paris = 07:00Z (CET, UTC+1).
const SLOT = new Date('2026-12-07T07:00:00.000Z');
const MONDAY_TICK = new Date('2026-12-07T07:00:00.000Z');
const WEDNESDAY_TICK = new Date('2026-12-09T07:00:00.000Z');
const TUESDAY_RESTART = new Date('2026-12-08T10:00:00.000Z');
// slot minus 6 / 13 calendar days, same local time (08:00 Paris on 1 Dec / 24 Nov).
const WEEKLY_WINDOW_START = new Date('2026-12-01T07:00:00.000Z');
const BIWEEKLY_WINDOW_START = new Date('2026-11-24T07:00:00.000Z');

const makeRun = (env: PiDigestEnvironmentEnum): PiDigestRunRecord =>
  ({
    pi_digest_run_id: 9,
    slot_at: SLOT,
    environment: env,
    frequency: 'weekly',
    timezone: 'Europe/Paris',
    started_at: MONDAY_TICK,
  }) as PiDigestRunRecord;

describe('PiDigestScheduler', () => {
  let raw: ReturnType<typeof baseRaw>;
  let isProduction: boolean;
  let enabledUpdatedAt: Date | null;
  let calls: string[];
  let existsStartedSince: jest.Mock;
  let claim: jest.Mock;
  let sweepInterrupted: jest.Mock;
  let run: jest.Mock;
  let scheduler: PiDigestScheduler;
  let errorSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let logSpy: jest.SpyInstance;

  beforeEach(() => {
    raw = baseRaw();
    isProduction = false;
    enabledUpdatedAt = new Date('2026-11-20T10:00:00.000Z');
    calls = [];
    existsStartedSince = jest.fn().mockImplementation(async () => {
      calls.push('guard');
      return false;
    });
    claim = jest.fn().mockImplementation(async (_s, env) => {
      calls.push('claim');
      return makeRun(env);
    });
    sweepInterrupted = jest.fn().mockResolvedValue(0);
    run = jest.fn().mockImplementation(async () => {
      calls.push('run');
    });

    const appConfig = {
      get ARI_IS_PRODUCTION() {
        return isProduction;
      },
    } as unknown as AppConfig;
    const envConfig = {
      PI_DIGEST_ENABLED: async () => raw.enabled,
      PI_DIGEST_FREQUENCY: async () => raw.frequency,
      PI_DIGEST_SEND_DAY: async () => raw.sendDay,
      PI_DIGEST_SEND_TIME: async () => raw.sendTime,
      PI_DIGEST_TEST_TO_EMAIL: async () => raw.testToEmail,
      DATE_FORMAT_TIMEZONE: async () => raw.timezone,
      PI_DIGEST_ENABLED_UPDATED_AT: async () => enabledUpdatedAt,
    } as unknown as EnvAppConfigUtil;

    scheduler = new PiDigestScheduler(
      appConfig,
      envConfig,
      {
        existsStartedSince,
        claim,
        sweepInterrupted,
      } as unknown as PiDigestRunRepository,
      { run } as unknown as PiDigestDeliveryService,
    );
    const logger = (scheduler as unknown as { logger: LoggerUtil }).logger;
    errorSpy = jest.spyOn(logger, '_error').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(logger, '_warn').mockImplementation(() => undefined);
    logSpy = jest.spyOn(logger, '_log').mockImplementation(() => undefined);
  });

  describe('tick', () => {
    it('seeded config (enabled false): no guard, no claim, no run, no log line', async () => {
      raw.enabled = present('false');
      await scheduler.tick(MONDAY_TICK);
      expect(existsStartedSince).not.toHaveBeenCalled();
      expect(claim).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['inactive or missing row', missing, 'missing'],
      ['yes', present('yes'), 'yes'],
    ])(
      'invalid ENABLED (%s): one error naming the key and the value, no claim',
      async (_label, enabled, shown) => {
        raw.enabled = enabled;
        await scheduler.tick(MONDAY_TICK);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        const message = String(errorSpy.mock.calls[0][0]);
        expect(message).toContain('ENABLED');
        expect(message).toContain(shown);
        expect(claim).not.toHaveBeenCalled();
        expect(run).not.toHaveBeenCalled();
      },
    );

    it('enabled with several invalid keys: one error per tick naming each key and value', async () => {
      raw.sendTime = present('8am');
      raw.frequency = present('monthly');
      await scheduler.tick(MONDAY_TICK);
      expect(errorSpy).toHaveBeenCalledTimes(1);
      const message = String(errorSpy.mock.calls[0][0]);
      expect(message).toContain('SEND_TIME');
      expect(message).toContain('8am');
      expect(message).toContain('FREQUENCY');
      expect(message).toContain('monthly');
      expect(claim).not.toHaveBeenCalled();
    });

    it('due slot: guard, then claim, then run, with the arguments of design 5.2', async () => {
      await scheduler.tick(MONDAY_TICK);
      expect(calls).toEqual(['guard', 'claim', 'run']);
      expect(existsStartedSince).toHaveBeenCalledWith(
        WEEKLY_WINDOW_START,
        PiDigestEnvironmentEnum.TEST,
      );
      expect(claim).toHaveBeenCalledWith(
        SLOT,
        PiDigestEnvironmentEnum.TEST,
        expect.objectContaining({
          frequency: 'weekly',
          timezone: 'Europe/Paris',
        }),
        MONDAY_TICK,
      );
      expect(run).toHaveBeenCalledWith(
        makeRun(PiDigestEnvironmentEnum.TEST),
        expect.objectContaining({
          frequency: 'weekly',
          sendDay: 'MONDAY',
          sendTime: '08:00',
          timezone: 'Europe/Paris',
          testAddresses: ['qa@example.org'],
        }),
      );
    });

    it('ARI_IS_PRODUCTION true: guard and claim use PROD', async () => {
      isProduction = true;
      await scheduler.tick(MONDAY_TICK);
      expect(existsStartedSince.mock.calls[0][1]).toBe(
        PiDigestEnvironmentEnum.PROD,
      );
      expect(claim.mock.calls[0][1]).toBe(PiDigestEnvironmentEnum.PROD);
    });

    it('biweekly: the guard window is 13 days back', async () => {
      raw.frequency = present('biweekly');
      await scheduler.tick(MONDAY_TICK);
      expect(existsStartedSince.mock.calls[0][0]).toEqual(
        BIWEEKLY_WINDOW_START,
      );
    });

    it('guard true (a run of any status, e.g. one that failed earlier today): no claim, not retried', async () => {
      existsStartedSince.mockResolvedValue(true);
      await scheduler.tick(MONDAY_TICK);
      expect(claim).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    });

    it('claim null (another instance won the slot): no run', async () => {
      claim.mockResolvedValue(null);
      await scheduler.tick(MONDAY_TICK);
      expect(claim).toHaveBeenCalledTimes(1);
      expect(run).not.toHaveBeenCalled();
    });

    it('a Wednesday tick for MONDAY: nothing, not even the guard', async () => {
      await scheduler.tick(WEDNESDAY_TICK);
      expect(existsStartedSince).not.toHaveBeenCalled();
      expect(claim).not.toHaveBeenCalled();
      expect(run).not.toHaveBeenCalled();
    });

    it('timezone missing: runs in UTC and warns once for that tick', async () => {
      raw.timezone = null;
      raw.sendTime = present('07:00');
      await scheduler.tick(MONDAY_TICK);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(claim.mock.calls[0][2]).toEqual(
        expect.objectContaining({ timezone: 'UTC' }),
      );
    });
  });

  describe('onStartup', () => {
    it('sweeps interrupted runs of this environment older than 4 hours (F-2)', async () => {
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(sweepInterrupted).toHaveBeenCalledWith(
        PiDigestEnvironmentEnum.TEST,
        new Date(TUESDAY_RESTART.getTime() - 4 * HOUR_MS),
        TUESDAY_RESTART,
      );
    });

    it('a swept run is logged', async () => {
      sweepInterrupted.mockResolvedValue(2);
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(logSpy.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(
        /interrupted/i,
      );
    });

    it('server down the whole day: warns once, naming the slot, with the weekly guard window', async () => {
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain(SLOT.toISOString());
      expect(existsStartedSince).toHaveBeenCalledWith(
        WEEKLY_WINDOW_START,
        PiDigestEnvironmentEnum.TEST,
      );
    });

    it('biweekly off-week (a run started inside the 13-day window): no warning', async () => {
      raw.frequency = present('biweekly');
      existsStartedSince.mockResolvedValue(true);
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(existsStartedSince).toHaveBeenCalledWith(
        BIWEEKLY_WINDOW_START,
        PiDigestEnvironmentEnum.TEST,
      );
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('a slot that passed before the digest was enabled: no warning', async () => {
      enabledUpdatedAt = new Date('2026-12-07T09:00:00.000Z');
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('no updated_at, or no enabled row (forward pointer 2): no warning', async () => {
      enabledUpdatedAt = null;
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('slot still inside its late window (same calendar date): no warning, the tick owns it', async () => {
      await scheduler.onStartup(new Date('2026-12-07T10:00:00.000Z'));
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('digest disabled or config invalid: no warning and no guard query', async () => {
      raw.enabled = present('false');
      await scheduler.onStartup(TUESDAY_RESTART);
      raw.enabled = present('yes');
      await scheduler.onStartup(TUESDAY_RESTART);
      expect(existsStartedSince).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    });
  });
});
