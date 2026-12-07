// @akili-spec changes/pi-activity-digest/pi-digest-schedule
// KZ-017: the wiring claim is asserted on the module metadata.
import { MessageMicroservice } from '../../tools/broker/message.microservice';
import { PiDigestDeliveryService } from './delivery/pi-digest-delivery.service';
import { PiDigestManualSendService } from './delivery/pi-digest-manual-send.service';
import { PiDigestScheduler } from './delivery/pi-digest-scheduler.service';
import { PiDigestDeliveryLogRepository } from './delivery/repositories/pi-digest-delivery-log.repository';
import { PiDigestRecipientsRepository } from './delivery/repositories/pi-digest-recipients.repository';
import { PiDigestRunRepository } from './delivery/repositories/pi-digest-run.repository';
import { PiDigestEmailRenderer } from './email/pi-digest-email.renderer';
import { PiDigestModule } from './pi-digest.module';
import { PiDigestService } from './pi-digest.service';
import { PiDigestRepository } from './repositories/pi-digest.repository';

describe('PiDigestModule wiring', () => {
  it('exports the renderer and the scheduler, and nothing else', () => {
    const exported = Reflect.getMetadata('exports', PiDigestModule);
    expect(exported).toHaveLength(2);
    expect(exported).toEqual(
      expect.arrayContaining([PiDigestEmailRenderer, PiDigestScheduler]),
    );
  });

  it('provides the delivery run, its three repositories and the broker client', () => {
    expect(Reflect.getMetadata('providers', PiDigestModule)).toEqual(
      expect.arrayContaining([
        PiDigestService,
        PiDigestRepository,
        PiDigestEmailRenderer,
        PiDigestScheduler,
        PiDigestDeliveryService,
        PiDigestManualSendService,
        PiDigestRunRepository,
        PiDigestDeliveryLogRepository,
        PiDigestRecipientsRepository,
        MessageMicroservice,
      ]),
    );
  });
});
