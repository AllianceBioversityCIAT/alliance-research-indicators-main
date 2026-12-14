// @akili-spec institutional-performance/institutional-indicators
import { Module } from '@nestjs/common';
import { ControlListsModule } from '../control-lists/control-lists.module';
import { OrganizationalStructureModule } from '../organizational-structure/organizational-structure.module';
import { StrategyFrameworkModule } from '../strategy-framework/strategy-framework.module';
import { InstitutionalKpisController } from './institutional-kpis.controller';
import { InstitutionalKpiChangeLogRepository } from './repositories/institutional-kpi-change-log.repository';
import { InstitutionalKpiRepository } from './repositories/institutional-kpi.repository';
import { InstitutionalKpiYearPersonRepository } from './repositories/institutional-kpi-year-person.repository';
import { InstitutionalKpiYearRepository } from './repositories/institutional-kpi-year.repository';
import { InstitutionalKpiYearSettingRepository } from './repositories/institutional-kpi-year-setting.repository';
import { InstitutionalKpiYearUnitRepository } from './repositories/institutional-kpi-year-unit.repository';
import { KpiReadService } from './kpi-read.service';
import { KpiReportingYearResolver } from './kpi-reporting-year.resolver';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiReportLookup } from './kpi-report-lookup';
import { KpiRulesService } from './kpi-rules.service';
import { KpiWriteService } from './kpi-write.service';
import { KpiControlListUsageProvider } from './usage/kpi-control-list-usage.provider';
import { KpiFrameworkUsageProvider } from './usage/kpi-framework-usage.provider';
import { KpiOrgUnitUsageProvider } from './usage/kpi-org-unit-usage.provider';

/**
 * Institutional KPIs module shell (design 2.1). T-05 declares the
 * repositories; T-06 adds the rules service, T-07 the write service and the
 * report-count registry, T-08 adds delete, carry forward and the reporting
 * deadline to the write service; T-09 adds the read service; T-10 the three usage providers
 * (registered in `onModuleInit`); T-11 adds the controller. The route node is `main.routes.ts` (`institutional-kpis`);
 * this module is imported by `EntitiesModule` (KZ-017: the route node alone
 * does not mount it).
 */
@Module({
  imports: [
    ControlListsModule,
    StrategyFrameworkModule,
    OrganizationalStructureModule,
  ],
  controllers: [InstitutionalKpisController],
  providers: [
    InstitutionalKpiRepository,
    InstitutionalKpiYearRepository,
    InstitutionalKpiYearPersonRepository,
    InstitutionalKpiYearUnitRepository,
    InstitutionalKpiChangeLogRepository,
    InstitutionalKpiYearSettingRepository,
    KpiRulesService,
    KpiReportCountRegistry,
    KpiReportLookup,
    KpiWriteService,
    KpiReadService,
    KpiReportingYearResolver,
    KpiFrameworkUsageProvider,
    KpiControlListUsageProvider,
    KpiOrgUnitUsageProvider,
  ],
  exports: [
    InstitutionalKpiRepository,
    InstitutionalKpiYearRepository,
    InstitutionalKpiChangeLogRepository,
    InstitutionalKpiYearSettingRepository,
    KpiReportCountRegistry,
    KpiReportLookup,
    KpiWriteService,
    KpiReadService,
    KpiReportingYearResolver,
  ],
})
export class InstitutionalKpisModule {}
