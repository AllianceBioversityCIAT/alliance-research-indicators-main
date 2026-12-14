import 'reflect-metadata';
import { Routes } from '@nestjs/core';
import { EntitiesModule } from '../entities.module';
import { route } from '../../routes/main.routes';
import { ControlListsModule } from '../control-lists/control-lists.module';
import { OrganizationalStructureModule } from '../organizational-structure/organizational-structure.module';
import { StrategyFrameworkModule } from '../strategy-framework/strategy-framework.module';
import { InstitutionalKpisModule } from './institutional-kpis.module';
import { InstitutionalKpisController } from './institutional-kpis.controller';
import { KpiReadService } from './kpi-read.service';
import { KpiReportLookup } from './kpi-report-lookup';
import { KpiReportingYearResolver } from './kpi-reporting-year.resolver';

/**
 * T-05 (docs/specs/institutional-performance/institutional-indicators),
 * KZ-017. A route node is not a registration: `RouterModule.register()` looks
 * the module up in `modulesContainer` and returns silently when absent, so
 * every handler 404s. This spec therefore asserts BOTH registrations, the
 * module-graph one (EntitiesModule imports) and the route node. It cannot
 * see HTTP reachability; that is the e2e boot of T-11.
 */
describe('InstitutionalKpisModule wiring (T-05, KZ-017)', () => {
  it('is listed in the EntitiesModule imports metadata', () => {
    const imports: unknown[] = Reflect.getMetadata('imports', EntitiesModule);

    expect(imports).toContain(InstitutionalKpisModule);
  });

  it('is registered at path institutional-kpis in main.routes', () => {
    const node = (route as Routes).find(
      (n) => (n as { path?: string }).path === 'institutional-kpis',
    ) as { module?: unknown } | undefined;

    expect(node).toBeDefined();
    expect(node.module).toBe(InstitutionalKpisModule);
  });

  it('imports the three modules the later tasks depend on', () => {
    const imports: unknown[] = Reflect.getMetadata(
      'imports',
      InstitutionalKpisModule,
    );

    expect(imports).toEqual(
      expect.arrayContaining([
        ControlListsModule,
        StrategyFrameworkModule,
        OrganizationalStructureModule,
      ]),
    );
  });

  it('provides and exports the singleton read service (T-09)', () => {
    expect(Reflect.getMetadata('providers', InstitutionalKpisModule)).toContain(
      KpiReadService,
    );
    expect(Reflect.getMetadata('exports', InstitutionalKpisModule)).toContain(
      KpiReadService,
    );
  });

  it('provides and exports the singleton reporting-year resolver (changes/kpi-reporting-year T-01)', () => {
    expect(Reflect.getMetadata('providers', InstitutionalKpisModule)).toContain(
      KpiReportingYearResolver,
    );
    expect(Reflect.getMetadata('exports', InstitutionalKpisModule)).toContain(
      KpiReportingYearResolver,
    );
  });

  it('declares the controller, so the route node has handlers to mount (T-11)', () => {
    expect(Reflect.getMetadata('controllers', InstitutionalKpisModule)).toEqual(
      [InstitutionalKpisController],
    );
  });

  it('provides and exports the singleton report-lookup port, so the reporting module can register into it (kpi-reporting T-07)', () => {
    expect(Reflect.getMetadata('providers', InstitutionalKpisModule)).toContain(
      KpiReportLookup,
    );
    expect(Reflect.getMetadata('exports', InstitutionalKpisModule)).toContain(
      KpiReportLookup,
    );
  });
});
