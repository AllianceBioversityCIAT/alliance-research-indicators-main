// @akili-spec institutional-performance/kpi-reporting
import { Module } from '@nestjs/common';
import { ControlListsModule } from '../control-lists/control-lists.module';
import { InstitutionalKpisModule } from '../institutional-kpis/institutional-kpis.module';
import { OrganizationalStructureModule } from '../organizational-structure/organizational-structure.module';
import { KpiReportingController } from './kpi-reporting.controller';
import { KpiReportCountsProvider } from './kpi-report-count.provider';
import { KpiReportLookupProviderImpl } from './kpi-report-lookup.provider';
import { ReportReadService } from './report-read.service';
import { ReportWriteService } from './report-write.service';
import { ReportingAccessService } from './reporting-access.service';
import { ReportingSwitchResolver } from './reporting-switch.resolver';

/**
 * KPI reporting module (kpi-reporting design 2.1): the controller (R0-R6), the
 * access, switch, read and write services and the child 4 providers. The route node is `main.routes.ts`
 * (`kpi-reporting`); this module is also imported by `EntitiesModule` (KZ-017:
 * the route node alone does not mount it).
 */
@Module({
  imports: [
    InstitutionalKpisModule,
    OrganizationalStructureModule,
    ControlListsModule,
  ],
  controllers: [KpiReportingController],
  providers: [
    ReportingSwitchResolver,
    ReportingAccessService,
    ReportWriteService,
    ReportReadService,
    KpiReportCountsProvider,
    KpiReportLookupProviderImpl,
  ],
  exports: [
    ReportingSwitchResolver,
    ReportingAccessService,
    ReportWriteService,
    ReportReadService,
  ],
})
export class KpiReportingModule {}
