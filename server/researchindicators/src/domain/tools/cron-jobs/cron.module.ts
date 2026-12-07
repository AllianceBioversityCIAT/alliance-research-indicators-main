import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { GlobalUtilsModule } from '../../shared/utils/global-utils.module';
import { SyncProcessLogModule } from '../../entities/sync-process-log/sync-process-log.module';
import { PiDigestModule } from '../../entities/pi-digest/pi-digest.module';
import { SelfApp } from '../broker/self.app';
import { TipCron } from './tip.cron';
import { SyncProcessLogCron } from './sync-process-log.cron';
import { PiDigestCron } from './pi-digest.cron';

@Module({
  imports: [
    GlobalUtilsModule,
    SyncProcessLogModule,
    PiDigestModule,
    ScheduleModule.forRoot({
      cronJobs: true,
    }),
  ],
  providers: [SelfApp, TipCron, SyncProcessLogCron, PiDigestCron],
})
export class CronModule {}
