// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { PiDigestScheduler } from '../../entities/pi-digest/delivery/pi-digest-scheduler.service';
import { LoggerUtil } from '../../shared/utils/logger.util';
import { PiDigestCron } from './pi-digest.cron';

describe('PiDigestCron', () => {
  const tick = jest.fn();
  const onStartup = jest.fn();
  let cron: PiDigestCron;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    tick.mockReset();
    onStartup.mockReset();
    cron = new PiDigestCron({
      tick,
      onStartup,
    } as unknown as PiDigestScheduler);
    const logger = (cron as unknown as { logger: LoggerUtil }).logger;
    errorSpy = jest.spyOn(logger, '_error').mockImplementation(() => undefined);
  });

  it('fires every 15 minutes (DD-1)', () => {
    expect(
      Reflect.getMetadata('SCHEDULE_CRON_OPTIONS', PiDigestCron.prototype.tick),
    ).toEqual(expect.objectContaining({ cronTime: '*/15 * * * *' }));
  });

  it('tick hands the scheduler the current instant', async () => {
    const before = Date.now();
    await cron.tick();
    const after = Date.now();
    expect(tick).toHaveBeenCalledTimes(1);
    const arg = tick.mock.calls[0][0] as Date;
    expect(arg).toBeInstanceOf(Date);
    expect(arg.getTime()).toBeGreaterThanOrEqual(before);
    expect(arg.getTime()).toBeLessThanOrEqual(after);
  });

  it('onApplicationBootstrap hands the scheduler the current instant', async () => {
    await cron.onApplicationBootstrap();
    expect(onStartup).toHaveBeenCalledTimes(1);
    expect(onStartup.mock.calls[0][0]).toBeInstanceOf(Date);
  });

  it('a scheduler error in the tick is caught and logged, never thrown', async () => {
    tick.mockRejectedValue(new Error('db down'));
    await expect(cron.tick()).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain('db down');
  });

  it('a startup error is caught and logged, so the app still boots', async () => {
    onStartup.mockRejectedValue(new Error('sweep failed'));
    await expect(cron.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain('sweep failed');
  });

  it('a non-Error rejection is logged too', async () => {
    tick.mockRejectedValue('boom');
    await cron.tick();
    expect(String(errorSpy.mock.calls[0][0])).toContain('boom');
  });
});
