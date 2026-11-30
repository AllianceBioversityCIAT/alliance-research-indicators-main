// @akili-spec changes/pi-activity-digest/pi-digest-aggregation
import { Module } from '@nestjs/common';
import { PiDigestEmailRenderer } from './email/pi-digest-email.renderer';
import { PiDigestController } from './pi-digest.controller';
import { PiDigestService } from './pi-digest.service';
import { PiDigestRepository } from './repositories/pi-digest.repository';

/**
 * DataSource and ReportingYearResolver are global (design §2.1, W-7).
 * This module imports nothing of its own.
 */
@Module({
  controllers: [PiDigestController],
  providers: [PiDigestService, PiDigestRepository, PiDigestEmailRenderer],
  exports: [PiDigestEmailRenderer],
})
export class PiDigestModule {}
