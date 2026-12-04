// @akili-spec changes/pi-activity-digest/pi-digest-schedule
// KZ-017: the wiring claim is asserted on the module metadata, not on a call sequence.
import { PiDigestScheduler } from '../../entities/pi-digest/delivery/pi-digest-scheduler.service';
import { PiDigestModule } from '../../entities/pi-digest/pi-digest.module';
import { CronModule } from './cron.module';
import { PiDigestCron } from './pi-digest.cron';

describe('CronModule wiring', () => {
  it('imports PiDigestModule (so PiDigestScheduler resolves for the cron)', () => {
    expect(Reflect.getMetadata('imports', CronModule)).toContain(
      PiDigestModule,
    );
  });

  it('provides PiDigestCron (the only @Cron and startup hook of the digest, P-1)', () => {
    expect(Reflect.getMetadata('providers', CronModule)).toContain(
      PiDigestCron,
    );
  });

  it('PiDigestModule does not register the cron itself (it is also loaded in the microservice, P-16)', () => {
    expect(Reflect.getMetadata('providers', PiDigestModule)).not.toContain(
      PiDigestCron,
    );
  });

  it('PiDigestModule exports the scheduler CronModule consumes', () => {
    expect(Reflect.getMetadata('exports', PiDigestModule)).toContain(
      PiDigestScheduler,
    );
  });
});
