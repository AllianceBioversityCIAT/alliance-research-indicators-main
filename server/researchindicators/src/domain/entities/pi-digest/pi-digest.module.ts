// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
// @akili-spec changes/pi-activity-digest/pi-digest-schedule
import { Module } from '@nestjs/common';
import { MessageMicroservice } from '../../tools/broker/message.microservice';
import { PiDigestDeliveryService } from './delivery/pi-digest-delivery.service';
import { PiDigestManualSendService } from './delivery/pi-digest-manual-send.service';
import { PiDigestScheduler } from './delivery/pi-digest-scheduler.service';
import { PiDigestDeliveryLogRepository } from './delivery/repositories/pi-digest-delivery-log.repository';
import { PiDigestRecipientsRepository } from './delivery/repositories/pi-digest-recipients.repository';
import { PiDigestRunRepository } from './delivery/repositories/pi-digest-run.repository';
import { PiDigestEmailRenderer } from './email/pi-digest-email.renderer';
import { PiDigestController } from './pi-digest.controller';
import { PiDigestService } from './pi-digest.service';
import { PiDigestRepository } from './repositories/pi-digest.repository';

/**
 * DataSource and ReportingYearResolver are global (design §2.1, W-7).
 * This module imports nothing of its own. It carries no `@Cron` and no startup
 * hook: it is also loaded in the microservice context (P-16); those live in
 * `PiDigestCron` inside `CronModule` (DD-12).
 */
@Module({
  controllers: [PiDigestController],
  providers: [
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
  ],
  exports: [PiDigestEmailRenderer, PiDigestScheduler],
})
export class PiDigestModule {}
