// @akili-spec institutional-performance/institutional-indicators
import { Module } from '@nestjs/common';
import { ControlListsModule } from '../control-lists/control-lists.module';
import { OrganizationalStructureModule } from '../organizational-structure/organizational-structure.module';
import { StrategyFrameworkModule } from '../strategy-framework/strategy-framework.module';
import { InstitutionalKpiChangeLogRepository } from './repositories/institutional-kpi-change-log.repository';
import { InstitutionalKpiRepository } from './repositories/institutional-kpi.repository';
import { InstitutionalKpiYearPersonRepository } from './repositories/institutional-kpi-year-person.repository';
import { InstitutionalKpiYearRepository } from './repositories/institutional-kpi-year.repository';
import { InstitutionalKpiYearSettingRepository } from './repositories/institutional-kpi-year-setting.repository';
import { InstitutionalKpiYearUnitRepository } from './repositories/institutional-kpi-year-unit.repository';
import { KpiReadService } from './kpi-read.service';
import { KpiReportCountRegistry } from './kpi-report-count.registry';
import { KpiRulesService } from './kpi-rules.service';
import { KpiWriteService } from './kpi-write.service';

/**
 * Institutional KPIs module shell (design 2.1). T-05 declares the
 * repositories; T-06 adds the rules service, T-07 the write service and the
 * report-count registry, T-08 adds delete, carry forward and the reporting
 * deadline to the write service; T-09 adds the read service; the usage providers
 * (T-10) and the controller (T-11) follow. The route node is `main.routes.ts` (`institutional-kpis`);
 * this module is imported by `EntitiesModule` (KZ-017: the route node alone
 * does not mount it).
 */
@Module({
  imports: [
    ControlListsModule,
    StrategyFrameworkModule,
    OrganizationalStructureModule,
  ],
  providers: [
    InstitutionalKpiRepository,
    InstitutionalKpiYearRepository,
    InstitutionalKpiYearPersonRepository,
    InstitutionalKpiYearUnitRepository,
    InstitutionalKpiChangeLogRepository,
    InstitutionalKpiYearSettingRepository,
    KpiRulesService,
    KpiReportCountRegistry,
    KpiWriteService,
    KpiReadService,
  ],
  exports: [
    InstitutionalKpiRepository,
    InstitutionalKpiYearRepository,
    InstitutionalKpiChangeLogRepository,
    InstitutionalKpiYearSettingRepository,
    KpiReportCountRegistry,
    KpiWriteService,
    KpiReadService,
  ],
})
export class InstitutionalKpisModule {}
