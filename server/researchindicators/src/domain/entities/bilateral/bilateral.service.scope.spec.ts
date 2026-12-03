import { Global, Module } from '@nestjs/common';
import { NestContainer } from '@nestjs/core';
import {
  INSTANCE_METADATA_SYMBOL,
  InstanceWrapper,
} from '@nestjs/core/injector/instance-wrapper';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { GlobalUtilsModule } from '../../shared/utils/global-utils.module';
import { SocketModule } from '../../tools/socket/socket.module';
import { BilateralModule } from './bilateral.module';
import { BilateralService } from './bilateral.service';
import { CapacitySharingBilateralIndicatorTypeHandler } from './handlers/capacity-sharing.handler';
import { InnovationDevelopmentBilateralIndicatorTypeHandler } from './handlers/innovation-development.handler';
import { KnowledgeProductBilateralIndicatorTypeHandler } from './handlers/knowledge-product.handler';
import { PolicyChangeBilateralIndicatorTypeHandler } from './handlers/policy-change.handler';

// @akili-spec changes/prms-auto-sync — T-06 / P-18, DD-7
//
// Scope is a property of a provider's WHOLE dependency tree, so the verdict
// here comes from Nest compiling the REAL BilateralModule: every real provider
// and imported module (including the real ResultPrmsSyncModule, whose
// PrmsAutoSyncTrigger is request-scoped through CurrentUserUtil), plus the
// app's real global modules (GlobalUtilsModule: CurrentUserUtil, ResultsUtil,
// AppConfig; SocketModule). The test names no request-scoped class: Nest's own
// InstanceWrapper.isDependencyTreeStatic() judges each direct dependency.
//
// MEASURED FINDING (2026-12-03): in the real tree BilateralService is ALREADY
// not a static tree, because four bilateral indicator-type handlers pull
// ResultCapacitySharingService / ResultInnovationDevService / ... which inject
// CurrentUserUtil (REQUEST). "Singleton by design" (bilateral.service.ts
// header) therefore does not hold transitively today. What this test pins is
// the invariant that can still be defended: no NEW request-scoped edge enters
// BilateralService. Its direct dependencies that are non-static must be exactly
// a subset of the pre-existing handlers; any other dependency (the PRMS
// trigger, CurrentUserUtil, ResultsUtil, ...) that is non-static, or a
// currently-static dependency that turns non-static, fails here.
//
// Only the database is replaced: DataSource and EntityManager (what
// TypeOrmModule.forRoot would supply) are inert stubs, so no connection is
// opened. They are leaves; nothing downstream of them is stubbed.
const inertDeep = (): unknown =>
  new Proxy(function () {}, {
    get: (_target, key) =>
      typeof key === 'symbol'
        ? key === Symbol.toPrimitive
          ? () => 'inert'
          : undefined
        : key === 'then'
          ? undefined
          : key === 'options'
            ? { type: 'mysql' }
            : inertDeep(),
    apply: () => inertDeep(),
  });

@Global()
@Module({
  providers: [
    { provide: DataSource, useValue: inertDeep() },
    { provide: EntityManager, useValue: inertDeep() },
  ],
  exports: [DataSource, EntityManager],
})
class InertDatabaseModule {}

describe('BilateralService scope (P-18)', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        InertDatabaseModule,
        GlobalUtilsModule,
        SocketModule,
        BilateralModule,
      ],
    }).compile();
  }, 60000);

  afterAll(async () => {
    await moduleRef?.close();
  });

  // Pre-existing non-static direct dependencies of BilateralService (measured
  // above). Adding to this list is a scope decision, not a test fix.
  const knownRequestScopedViaHandlers = [
    CapacitySharingBilateralIndicatorTypeHandler,
    InnovationDevelopmentBilateralIndicatorTypeHandler,
    KnowledgeProductBilateralIndicatorTypeHandler,
    PolicyChangeBilateralIndicatorTypeHandler,
  ];

  const directDependencies = (): InstanceWrapper[] => {
    const container = (moduleRef as unknown as { container: NestContainer })
      .container;
    const bilateralModule = [...container.getModules().values()].find(
      (m) => m.metatype === BilateralModule,
    );
    const wrapper = bilateralModule?.providers.get(BilateralService);
    expect(wrapper).toBeDefined();
    const meta = (
      wrapper as unknown as Record<symbol, { dependencies?: InstanceWrapper[] }>
    )[INSTANCE_METADATA_SYMBOL];
    return meta.dependencies ?? [];
  };

  const label = (w: InstanceWrapper) => String(w.name ?? w.metatype?.name);

  it('reads the real dependency list (guards the test itself)', () => {
    const names = directDependencies().map(label);
    expect(names).toEqual(
      expect.arrayContaining([
        'DataSource',
        'ReportingYearResolver',
        'CapacitySharingBilateralIndicatorTypeHandler',
      ]),
    );
  });

  it('no direct dependency is request-scoped except the pre-existing handlers', () => {
    const offenders = directDependencies()
      .filter((w) => !w.isDependencyTreeStatic())
      .filter(
        (w) =>
          !knownRequestScopedViaHandlers.some(
            (known) => known === (w.metatype as unknown),
          ),
      )
      .map(label);

    expect(offenders).toEqual([]);
  });
});
