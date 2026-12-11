// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import {
  BadRequestException,
  ConflictException,
  Global,
  Module,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { InstitutionalKpisModule } from '../src/domain/entities/institutional-kpis/institutional-kpis.module';
import { InstitutionalKpiChangeLog } from '../src/domain/entities/institutional-kpis/entities/institutional-kpi-change-log.entity';
import { InstitutionalKpiYear } from '../src/domain/entities/institutional-kpis/entities/institutional-kpi-year.entity';
import { CreateKpiDto } from '../src/domain/entities/institutional-kpis/dto/create-kpi.dto';
import { UpdateKpiDto } from '../src/domain/entities/institutional-kpis/dto/update-kpi.dto';
import { KpiReportCountRegistry } from '../src/domain/entities/institutional-kpis/kpi-report-count.registry';
import { KpiReadService } from '../src/domain/entities/institutional-kpis/kpi-read.service';
import { KpiWriteService } from '../src/domain/entities/institutional-kpis/kpi-write.service';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * T-08: delete of one KPI year, carry forward to the next year and the
 * reporting deadline on the real scratch schema (R-KPI-013, 014, 016, 017,
 * 021; KZ-001: every property below is asserted on database rows, never on a
 * call sequence).
 *
 * KZ-017, what this file cannot reach: it boots `InstitutionalKpisModule`
 * through the Nest container with `CurrentUserUtil` replaced, not the HTTP
 * stack, `GlobalExceptions` or `EntitiesModule` (T-11 owns those). Only
 * `__T10_` portfolios are written; seeded rows of other modules are read.
 * The injected failures replace `EntityManager.prototype.insert` for the
 * change-log entity only; an implementation that wrote the log through raw
 * SQL would not be hit and the test would fail on "rejects", never pass.
 * Jest config: `test/jest-integration.json`.
 */

const LEVEL_STRATEGIC = 15;
const UOM_COUNT = 2;
const DIRECTION = 8;
const FREQUENCY = 14;
const NONE = { reports: 0, sharedContributions: 0 };

describe('KPI delete, carry forward and reporting deadline on the scratch schema (T-08)', () => {
  let dataSource: DataSource;
  let fixtures: StrategyFrameworkFixtures;
  let moduleRef: TestingModule;
  let service: KpiWriteService;
  let reader: KpiReadService;
  let staff: string[] = [];
  let seam: Record<number, { reports: number; sharedContributions: number }> =
    {};
  let failingProvider = false;
  // changes/kpi-reporting-year (T-03): the scratch KPI.REPORTING_YEAR row as
  // found, restored after every test and in afterAll (value AND is_active).
  const RY_KEY = 'KPI.REPORTING_YEAR';
  let ryOriginal: { simple_value: string | null; is_active: number } | null =
    null;
  const setReportingYear = async (value: string): Promise<void> => {
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = 1 WHERE `key` = ?',
      [value, RY_KEY],
    );
  };
  const restoreReportingYear = async (): Promise<void> => {
    if (!ryOriginal || !dataSource?.isInitialized) return;
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = ? WHERE `key` = ?',
      [ryOriginal.simple_value, ryOriginal.is_active, RY_KEY],
    );
  };
  const readOnlyBody = (year: number, ry: number) => ({
    description: `${year} is read-only: years before the reporting year (${ry}) cannot be changed.`,
    rule: 'year_read_only',
    year,
    reportingYear: ry,
  });
  const bodyOf = (error: unknown): Record<string, unknown> =>
    (
      (error as ConflictException).getResponse() as {
        message: Record<string, unknown>;
      }
    ).message;

  beforeAll(async () => {
    dataSource = await createStfDataSource('institutional-kpis-delete-carry');
    fixtures = new StrategyFrameworkFixtures(dataSource);
    const [ryRow] = (await dataSource.query(
      'SELECT simple_value, is_active FROM app_config WHERE `key` = ?',
      [RY_KEY],
    )) as Array<{ simple_value: string | null; is_active: number }>;
    ryOriginal = ryRow ?? null;

    @Global()
    @Module({
      providers: [{ provide: CurrentUserUtil, useValue: { user_id: 1 } }],
      exports: [CurrentUserUtil],
    })
    class KpiTestGlobalModule {}

    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRootAsync({
          useFactory: () => ({
            type: 'mysql' as const,
            synchronize: false,
            migrationsRun: false,
            logging: false,
            retryAttempts: 1,
            autoLoadEntities: false,
            manualInitialization: true,
          }),
          dataSourceFactory: async () => dataSource,
        }),
        KpiTestGlobalModule,
        InstitutionalKpisModule,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .compile();
    await moduleRef.init();
    service = moduleRef.get(KpiWriteService, { strict: false });
    reader = moduleRef.get(KpiReadService, { strict: false });
    moduleRef.get(KpiReportCountRegistry, { strict: false }).register({
      consumerName: 't08-test-provider',
      countByKpiYearIds: async (ids) => {
        if (failingProvider) throw new Error('provider unavailable');
        return Object.fromEntries(ids.map((id) => [id, seam[id] ?? NONE]));
      },
    });
    const rows = (await dataSource.query(
      'SELECT carnet FROM alliance_user_staff WHERE is_active = 1 ORDER BY carnet LIMIT 3',
    )) as Array<{ carnet: string }>;
    staff = rows.map((r) => r.carnet);
  }, 120000);

  afterEach(async () => {
    jest.restoreAllMocks();
    seam = {};
    failingProvider = false;
    await restoreReportingYear();
  });

  afterAll(async () => {
    try {
      await restoreReportingYear();
      const ids = fixtures?.portfolioIds ?? [];
      if (ids.length > 0) {
        const marks = ids.map(() => '?').join(', ');
        for (const table of [
          'institutional_kpi_change_log',
          'institutional_kpi_year_settings',
          'institutional_kpi_years',
          'institutional_kpis',
        ]) {
          await dataSource.query(
            `DELETE FROM ${table} WHERE portfolio_id IN (${marks})`,
            ids,
          );
        }
      }
      await fixtures?.cleanup();
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  // ---------------------------------------------------------------- fixtures

  interface World {
    portfolioId: number;
    indicatorA: number;
    indicatorB: number;
    objective: Record<string, number>;
  }

  /** `objectives` maps a year to the IOB codes created for it, in id order. */
  const world = async (
    suffix: string,
    objectives: Record<number, string[]> = {
      2026: ['IOB-A', 'IOB-B', 'IOB-C'],
      2027: ['IOB-A', 'IOB-C'],
    },
  ): Promise<World> => {
    const portfolioId = await fixtures.portfolio(`KPIDC-${suffix}`);
    const level = async (depth: number, indicator: number) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO framework_levels (portfolio_id, depth, name, plural_name, short_label, is_indicator_level, created_at)
             VALUES (?, ?, ?, ?, ?, ?, NOW())`,
            [
              portfolioId,
              depth,
              `L${depth}`,
              `L${depth}s`,
              `L${depth}`,
              indicator,
            ],
          )
        ).insertId,
      );
    const l1 = await level(1, 0);
    const l2 = await level(2, 1);
    const element = async (
      levelId: number,
      parentId: number | null,
      code: string,
    ) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO framework_elements (portfolio_id, level_id, parent_id, code, name, created_at)
             VALUES (?, ?, ?, ?, ?, NOW())`,
            [portfolioId, levelId, parentId, code, `Element ${code}`],
          )
        ).insertId,
      );
    const root = await element(l1, null, '1');
    const indicatorA = await element(l2, root, '1.1');
    const indicatorB = await element(l2, root, '1.2');
    const objective: Record<string, number> = {};
    for (const [year, codes] of Object.entries(objectives)) {
      for (const code of codes) {
        objective[`${year}:${code}`] = Number(
          (
            await dataSource.query(
              `INSERT INTO institutional_objectives (portfolio_id, year, code, statement, created_at)
               VALUES (?, ?, ?, 'objective', NOW())`,
              [portfolioId, Number(year), code],
            )
          ).insertId,
        );
      }
    }
    return { portfolioId, indicatorA, indicatorB, objective };
  };

  const dtoOf = <T>(value: Record<string, unknown>) => value as unknown as T;
  const create = (w: World, over: Record<string, unknown> = {}) =>
    service.create(
      dtoOf<CreateKpiDto>({
        portfolioId: w.portfolioId,
        year: 2026,
        indicatorElementId: w.indicatorA,
        statement: 'Statement',
        ...over,
      }),
    );
  const update = (
    id: number,
    rowVersion: number,
    over: Record<string, unknown>,
  ) => service.update(id, dtoOf<UpdateKpiDto>({ rowVersion, ...over }));

  /** Every field of the KPI year (R-KPI-006...012), as the API would accept it. */
  const fullKpi = async (w: World, over: Record<string, unknown> = {}) => {
    const kpi = await create(w, {
      statement: 'Full statement',
      calculationMethod: 'Calculation text',
      unitValueId: UOM_COUNT,
      directionValueId: DIRECTION,
      frequencyValueId: FREQUENCY,
      levelValueId: LEVEL_STRATEGIC,
      baseline: '5',
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
      ],
      presentToSmt: true,
      jointReporting: true,
      dataSource: 'Data source text',
      evidence: 'Evidence text',
      comments: 'Comments text',
      owners: [staff[0], staff[1]],
      custodians: [staff[1]],
      objectiveId: w.objective['2026:IOB-A'],
      ...over,
    });
    // The two seeded-only columns (no write path sets them): set by SQL.
    await dataSource.query(
      "UPDATE institutional_kpi_years SET readiness = 'Ready text', legacy_owner_text = 'Legacy owner text', previous_target = 5.25 WHERE id = ?",
      [kpi.kpiYearId],
    );
    return kpi;
  };

  interface YearState {
    row: Record<string, unknown>;
    people: Array<Record<string, unknown>>;
    units: Array<Record<string, unknown>>;
  }
  const stateOf = async (kpiYearId: number): Promise<YearState> => ({
    row: (
      (await dataSource.query(
        'SELECT * FROM institutional_kpi_years WHERE id = ?',
        [kpiYearId],
      )) as Array<Record<string, unknown>>
    )[0],
    people: (await dataSource.query(
      'SELECT role, staff_carnet, position FROM institutional_kpi_year_people WHERE kpi_year_id = ? ORDER BY role, position',
      [kpiYearId],
    )) as Array<Record<string, unknown>>,
    units: (await dataSource.query(
      'SELECT org_unit_id, unit_target, position FROM institutional_kpi_year_units WHERE kpi_year_id = ? ORDER BY position',
      [kpiYearId],
    )) as Array<Record<string, unknown>>,
  });
  const yearRowOf = async (
    w: World,
    kpiId: number,
    year: number,
  ): Promise<Record<string, unknown> | undefined> =>
    (
      (await dataSource.query(
        'SELECT * FROM institutional_kpi_years WHERE portfolio_id = ? AND kpi_id = ? AND year = ?',
        [w.portfolioId, kpiId, year],
      )) as Array<Record<string, unknown>>
    )[0];
  const countOf = async (sql: string, params: unknown[]): Promise<number> =>
    Number(
      (
        (await dataSource.query(sql, params)) as Array<{ n: number | string }>
      )[0].n,
    );
  const yearCount = (w: World, year: number) =>
    countOf(
      'SELECT COUNT(*) AS n FROM institutional_kpi_years WHERE portfolio_id = ? AND year = ?',
      [w.portfolioId, year],
    );
  /** People plus unit rows hanging off every KPI year of the portfolio-year. */
  const childCount = (w: World, year: number) =>
    countOf(
      `SELECT (SELECT COUNT(*) FROM institutional_kpi_year_people p JOIN institutional_kpi_years y ON y.id = p.kpi_year_id WHERE y.portfolio_id = ? AND y.year = ?)
            + (SELECT COUNT(*) FROM institutional_kpi_year_units u JOIN institutional_kpi_years y ON y.id = u.kpi_year_id WHERE y.portfolio_id = ? AND y.year = ?) AS n`,
      [w.portfolioId, year, w.portfolioId, year],
    );
  const logs = async (portfolioId: number) =>
    (await dataSource.query(
      'SELECT kpi_id, year, action, changes FROM institutional_kpi_change_log WHERE portfolio_id = ? ORDER BY id',
      [portfolioId],
    )) as Array<{
      kpi_id: number | null;
      year: number;
      action: string;
      changes: Record<string, { old: unknown; new: unknown }>;
    }>;
  const descriptionOf = (error: unknown): string =>
    (
      (error as ConflictException).getResponse() as {
        message: { description: string };
      }
    ).message.description;
  const rejectionOf = async (promise: Promise<unknown>): Promise<unknown> =>
    promise.then(
      () => {
        throw new Error('expected the call to be rejected');
      },
      (e: unknown) => e,
    );

  /** Replaces the insert of the change-log entity by a rejection; all other inserts pass through. */
  const injectLogInsertFailure = () => {
    const original = EntityManager.prototype.insert as (
      ...a: unknown[]
    ) => Promise<unknown>;
    return jest
      .spyOn(EntityManager.prototype, 'insert')
      .mockImplementation(function (
        this: EntityManager,
        target: unknown,
        values: unknown,
      ) {
        if (target === InstitutionalKpiChangeLog) {
          return Promise.reject(new Error('injected change-log failure'));
        }
        return original.call(this, target, values);
      } as never);
  };

  /** Rejects the physical delete of a KPI year row; every other delete passes through. */
  const injectYearDeleteFailure = () => {
    const original = EntityManager.prototype.delete as (
      ...a: unknown[]
    ) => Promise<unknown>;
    return jest
      .spyOn(EntityManager.prototype, 'delete')
      .mockImplementation(function (
        this: EntityManager,
        target: unknown,
        criteria: unknown,
      ) {
        if (target === InstitutionalKpiYear) {
          return Promise.reject(new Error('injected year-row delete failure'));
        }
        return original.call(this, target, criteria);
      } as never);
  };

  /**
   * What child 3's `updateObjective` and `deleteObjective` do first: lock the
   * IOB row `FOR UPDATE`, on another connection with a 1 s lock wait. Returns
   * the MySQL errno when it had to wait (1205) or `'acquired'`.
   */
  const tryLockObjective = async (
    objectiveId: number,
  ): Promise<number | 'acquired'> => {
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    try {
      await runner.query('SET SESSION innodb_lock_wait_timeout = 1');
      await runner.startTransaction();
      await runner.query(
        'SELECT id FROM institutional_objectives WHERE id = ? FOR UPDATE',
        [objectiveId],
      );
      return 'acquired';
    } catch (error) {
      const e = error as { errno?: number; driverError?: { errno?: number } };
      return e.errno ?? e.driverError?.errno ?? -1;
    } finally {
      await runner.rollbackTransaction().catch(() => undefined);
      await runner.release();
    }
  };

  // ------------------------------------------------------------------ delete

  it('R-KPI-013 scenario Delete in one year: 2027 is removed with its people and units, 2026 and the identity stay unchanged', async () => {
    const w = await world('DEL-ONE');
    const kpi = await fullKpi(w);
    const other = await create(w, { statement: 'Other KPI' });
    await service.carryForward(w.portfolioId, 2026);
    const id2027 = Number((await yearRowOf(w, kpi.kpiId, 2027))?.id);
    const otherId2027 = Number((await yearRowOf(w, other.kpiId, 2027))?.id);
    expect(await childCount(w, 2027)).toBeGreaterThan(0);
    const before2026 = await stateOf(kpi.kpiYearId);
    const otherBefore2027 = await stateOf(otherId2027);

    await expect(service.delete(id2027, 1)).resolves.toMatchObject({
      kpiYearId: id2027,
      kpiId: kpi.kpiId,
      code: kpi.code,
      year: 2027,
    });

    expect(await yearRowOf(w, kpi.kpiId, 2027)).toBeUndefined();
    expect(
      await countOf(
        'SELECT COUNT(*) AS n FROM institutional_kpi_year_people WHERE kpi_year_id = ?',
        [id2027],
      ),
    ).toBe(0);
    expect(
      await countOf(
        'SELECT COUNT(*) AS n FROM institutional_kpi_year_units WHERE kpi_year_id = ?',
        [id2027],
      ),
    ).toBe(0);
    // AND IT MUST still be listed in 2026 with its values, other KPIs of 2027 untouched.
    expect(await stateOf(kpi.kpiYearId)).toEqual(before2026);
    expect(await stateOf(otherId2027)).toEqual(otherBefore2027);
    // The identity row is never deleted (T-05 forward pointer: RESTRICT relies on it).
    expect(
      await countOf(
        'SELECT COUNT(*) AS n FROM institutional_kpis WHERE id = ?',
        [kpi.kpiId],
      ),
    ).toBe(1);
    // The 2027 year History shows the delete.
    const deletes = (await logs(w.portfolioId)).filter(
      (l) => l.action === 'delete',
    );
    expect(deletes).toHaveLength(1);
    expect(deletes[0]).toMatchObject({ year: 2027 });
    expect(Number(deletes[0].kpi_id)).toBe(kpi.kpiId);
  });

  it('R-KPI-013 AC.1 / R-KPI-014: the delete snapshot holds every field, the people, the units and their targets', async () => {
    const w = await world('SNAPSHOT');
    const kpi = await fullKpi(w);
    const before = await stateOf(kpi.kpiYearId);
    expect(Number(before.row.row_version)).toBe(1);

    await service.delete(kpi.kpiYearId, 1);

    const entry = (await logs(w.portfolioId)).find(
      (l) => l.action === 'delete',
    );
    expect(entry).toBeDefined();
    const changes = entry!.changes;
    const expected: Record<string, unknown> = {
      code: kpi.code,
      indicatorElementId: w.indicatorA,
      objectiveId: w.objective['2026:IOB-A'],
      statement: 'Full statement',
      calculationMethod: 'Calculation text',
      unitValueId: UOM_COUNT,
      directionValueId: DIRECTION,
      frequencyValueId: FREQUENCY,
      levelValueId: LEVEL_STRATEGIC,
      baseline: '5',
      targetValue: 7,
      previousTarget: 5.25,
      targetMode: 'BY_UNIT',
      presentToSmt: true,
      jointReporting: true,
      dataSource: 'Data source text',
      evidence: 'Evidence text',
      comments: 'Comments text',
      readiness: 'Ready text',
      legacyOwnerText: 'Legacy owner text',
      rowVersion: 1,
      owners: [staff[0], staff[1]],
      custodians: [staff[1]],
      units: [1, 2],
      unitTargets: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
      ],
    };
    expect(Object.keys(changes).sort()).toEqual(Object.keys(expected).sort());
    for (const [key, value] of Object.entries(expected)) {
      expect(changes[key]).toEqual({ old: value, new: null });
    }
  });

  it('R-KPI-013: the delete snapshot of a minimal KPI still lists every field, the empty ones as null, false or []', async () => {
    const w = await world('SNAPSHOT-EMPTY');
    const kpi = await create(w);
    await service.delete(kpi.kpiYearId, 1);

    const entry = (await logs(w.portfolioId)).find(
      (l) => l.action === 'delete',
    );
    const gone = (old: unknown) => ({ old, new: null });
    expect(entry!.changes).toEqual({
      code: gone(kpi.code),
      indicatorElementId: gone(w.indicatorA),
      statement: gone('Statement'),
      objectiveId: gone(null),
      calculationMethod: gone(null),
      unitValueId: gone(null),
      directionValueId: gone(null),
      frequencyValueId: gone(null),
      levelValueId: gone(null),
      baseline: gone(null),
      targetValue: gone(null),
      previousTarget: gone(null),
      targetMode: gone('ORGANIZATION'),
      presentToSmt: gone(null),
      jointReporting: gone(false),
      dataSource: gone(null),
      evidence: gone(null),
      comments: gone(null),
      readiness: gone(null),
      legacyOwnerText: gone(null),
      rowVersion: gone(1),
      owners: gone([]),
      custodians: gone([]),
      units: gone([]),
      unitTargets: gone([]),
    });
  });

  it('R-KPI-013 AC.2 / R-KPI-021 AC.2: a seam provider reporting N=2 blocks the delete with 409 and nothing is removed; 0 deletes', async () => {
    const w = await world('SEAM-DEL');
    const kpi = await fullKpi(w);
    const before = await stateOf(kpi.kpiYearId);
    const logsBefore = await logs(w.portfolioId);

    seam[kpi.kpiYearId] = { reports: 2, sharedContributions: 0 };
    const error = await rejectionOf(service.delete(kpi.kpiYearId, 1));
    expect(error).toBeInstanceOf(ConflictException);
    expect(descriptionOf(error)).toBe(
      'Reports exist. Delete is not possible for this year.',
    );
    expect(await stateOf(kpi.kpiYearId)).toEqual(before);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);

    // Shared contributions alone do not block a delete (only drafts or submitted reports do).
    seam[kpi.kpiYearId] = { reports: 0, sharedContributions: 3 };
    await expect(service.delete(kpi.kpiYearId, 1)).resolves.toMatchObject({
      kpiYearId: kpi.kpiYearId,
    });
    expect(await stateOf(kpi.kpiYearId).then((s) => s.row)).toBeUndefined();
  });

  it('R-KPI-013: a seam that cannot be read fails closed: the delete is rejected and nothing is removed', async () => {
    const w = await world('SEAM-DOWN');
    const kpi = await fullKpi(w);
    const before = await stateOf(kpi.kpiYearId);
    failingProvider = true;
    await expect(service.delete(kpi.kpiYearId, 1)).rejects.toThrow(
      'provider unavailable',
    );
    expect(await stateOf(kpi.kpiYearId)).toEqual(before);
    expect(await logs(w.portfolioId)).toHaveLength(1);
  });

  it('R-KPI-012 AC.2: joint reporting off is 409 while the seam reports 2 shared contributions; allowed at 0', async () => {
    const w = await world('SEAM-JR');
    const kpi = await fullKpi(w);
    seam[kpi.kpiYearId] = { reports: 0, sharedContributions: 2 };
    const error = await rejectionOf(
      update(kpi.kpiYearId, 1, { jointReporting: false }),
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(descriptionOf(error)).toMatch(
      /^This KPI has 2 shared contributions/,
    );
    expect(Number((await stateOf(kpi.kpiYearId)).row.joint_reporting)).toBe(1);
    seam[kpi.kpiYearId] = NONE;
    await expect(
      update(kpi.kpiYearId, 1, { jointReporting: false }),
    ).resolves.toMatchObject({ changed: true });
    expect(Number((await stateOf(kpi.kpiYearId)).row.joint_reporting)).toBe(0);
  });

  it('R-KPI-015 AC.1: a stale version is 409 and nothing is deleted; an unknown KPI year is 404', async () => {
    const w = await world('DEL-STALE');
    const kpi = await fullKpi(w);
    await update(kpi.kpiYearId, 1, { comments: 'changed' });
    const error = await rejectionOf(service.delete(kpi.kpiYearId, 1));
    expect(error).toBeInstanceOf(ConflictException);
    expect(descriptionOf(error)).toMatch(
      /^This KPI was changed by .+ at \d\d:\d\d\. Reload to see their changes\.$/,
    );
    expect(Number((await stateOf(kpi.kpiYearId)).row.row_version)).toBe(2);
    expect(
      (await logs(w.portfolioId)).filter((l) => l.action === 'delete'),
    ).toHaveLength(0);
    await expect(service.delete(kpi.kpiYearId, 2)).resolves.toBeDefined();
    await expect(service.delete(kpi.kpiYearId, 2)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('R-KPI-013 / KZ-001: when the snapshot log insert fails the delete fails with it; the year row, people and units are all still there and no entry exists', async () => {
    const w = await world('DEL-ATOMIC');
    const kpi = await fullKpi(w);
    const before = await stateOf(kpi.kpiYearId);
    expect(before.people).toHaveLength(3);
    expect(before.units).toHaveLength(2);
    const logsBefore = await logs(w.portfolioId);

    const spy = injectLogInsertFailure();
    await expect(service.delete(kpi.kpiYearId, 1)).rejects.toThrow(
      'injected change-log failure',
    );
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();

    expect(await stateOf(kpi.kpiYearId)).toEqual(before);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);

    // Second injection: the snapshot entry WAS written, then the year-row delete fails.
    // The entry must go with it: no log row, and the row, people and units stay.
    const deleteSpy = injectYearDeleteFailure();
    await expect(service.delete(kpi.kpiYearId, 1)).rejects.toThrow(
      'injected year-row delete failure',
    );
    expect(deleteSpy).toHaveBeenCalled();
    deleteSpy.mockRestore();
    expect(await stateOf(kpi.kpiYearId)).toEqual(before);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);
  });

  it('R-KPI-013 AC.1: delete then carry forward into the emptied year recreates it; while the year has another KPI the deleted one stays out', async () => {
    const w = await world('DEL-RECREATE');
    const a = await create(w, { statement: 'A' });
    await service.carryForward(w.portfolioId, 2026);
    const oldId = Number((await yearRowOf(w, a.kpiId, 2027))?.id);
    await service.delete(oldId, 1);
    expect(await yearCount(w, 2027)).toBe(0);

    const again = await service.carryForward(w.portfolioId, 2026);
    expect(again.copied).toBe(1);
    const recreated = await yearRowOf(w, a.kpiId, 2027);
    expect(recreated).toBeDefined();
    expect(Number(recreated!.id)).not.toBe(oldId);
    expect(Number(recreated!.kpi_id)).toBe(a.kpiId);
    expect((await logs(w.portfolioId)).map((l) => l.action)).toEqual([
      'create',
      'carry_forward',
      'delete',
      'carry_forward',
    ]);

    // Second scenario: B exists in 2027 -> A, deleted there, cannot come back through a carry forward.
    const w2 = await world('DEL-STAYS-OUT');
    const a2 = await create(w2, { statement: 'A' });
    const b2 = await create(w2, { statement: 'B' });
    await service.carryForward(w2.portfolioId, 2026);
    await service.delete(Number((await yearRowOf(w2, a2.kpiId, 2027))?.id), 1);
    await expect(
      service.carryForward(w2.portfolioId, 2026),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await yearRowOf(w2, a2.kpiId, 2027)).toBeUndefined();
    expect(await yearRowOf(w2, b2.kpiId, 2027)).toBeDefined();
  });

  // ----------------------------------------------------------- carry forward

  it('R-RPT-001 AC.4: carry forward creates Draft KPI years even when the source year is Published; the source row stays Published (by SELECT)', async () => {
    const w = await world('CF-STATUS');
    const full = await fullKpi(w);
    const other = await create(w, { statement: 'Other' });
    await service.publish(full.kpiYearId, 1);
    // Draw the line the carried rows could cross: the source really is PUBLISHED.
    const statusOf = async (id: number) =>
      (
        (await dataSource.query(
          'SELECT status FROM institutional_kpi_years WHERE id = ?',
          [id],
        )) as Array<{ status: string }>
      )[0].status;
    expect(await statusOf(full.kpiYearId)).toBe('PUBLISHED');

    await service.carryForward(w.portfolioId, 2026);

    const carried = (await dataSource.query(
      'SELECT kpi_id, status FROM institutional_kpi_years WHERE portfolio_id = ? AND year = 2027 ORDER BY kpi_id',
      [w.portfolioId],
    )) as Array<{ kpi_id: number; status: string }>;
    expect(carried.map((r) => Number(r.kpi_id))).toEqual(
      [full.kpiId, other.kpiId].sort((a, b) => a - b),
    );
    expect(carried.map((r) => r.status)).toEqual(['DRAFT', 'DRAFT']);
    expect(await statusOf(full.kpiYearId)).toBe('PUBLISHED');
    expect(await statusOf(other.kpiYearId)).toBe('DRAFT');
  });

  it('R-KPI-016 scenario Next year objectives missing: 409 with the message and NOT ONE 2027 row is written', async () => {
    const w = await world('CF-NO-IOB', { 2026: ['IOB-A'], 2027: [] });
    const kpi = await fullKpi(w);
    const before = await stateOf(kpi.kpiYearId);
    const logsBefore = await logs(w.portfolioId);

    const error = await rejectionOf(service.carryForward(w.portfolioId, 2026));
    expect(error).toBeInstanceOf(ConflictException);
    expect(descriptionOf(error)).toBe(
      'Add the 2027 Institutional Objectives first (ODS Admin › Institutional Objectives).',
    );
    expect(await yearCount(w, 2027)).toBe(0);
    expect(await childCount(w, 2027)).toBe(0);
    expect(await stateOf(kpi.kpiYearId)).toEqual(before);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);
  });

  it('R-KPI-016 AC.1: 2027 already holding one KPI year is 409 and copies nothing', async () => {
    const w = await world('CF-HAS-KPI');
    await fullKpi(w);
    await create(w, { statement: 'Second' });
    await create(w, { year: 2027, statement: 'Already in 2027' });
    expect(await yearCount(w, 2027)).toBe(1);
    const logsBefore = await logs(w.portfolioId);

    const error = await rejectionOf(service.carryForward(w.portfolioId, 2026));
    expect(error).toBeInstanceOf(ConflictException);
    expect(descriptionOf(error)).toMatch(/already has KPIs/);
    expect(await yearCount(w, 2027)).toBe(1);
    expect(await yearCount(w, 2026)).toBe(2);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);
  });

  it('R-KPI-016 AC.1: the portfolio last year and a year without KPIs are 400', async () => {
    const w = await world('CF-RANGE', {
      2026: ['IOB-A'],
      2027: ['IOB-A'],
      2030: ['IOB-A'],
    });
    await create(w, { year: 2030 });
    await expect(
      service.carryForward(w.portfolioId, 2030),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.carryForward(w.portfolioId, 2026),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.carryForward(w.portfolioId, 2020),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await yearCount(w, 2027)).toBe(0);
  });

  it('R-KPI-016 scenario Copy / AC.2: same ids, every field, blank targets, previous target kept, objective mapped by CODE with one unmatched, 2026 untouched', async () => {
    // 2026 IOB-A, IOB-B, IOB-C; 2027 IOB-A, IOB-C: IOB-B has no 2027 counterpart (disqualifier honoured).
    const w = await world('CF-COPY');
    const full = await fullKpi(w);
    const unmatched = await create(w, {
      statement: 'Objective B',
      objectiveId: w.objective['2026:IOB-B'],
      targetValue: 12,
      unitValueId: UOM_COUNT,
    });
    const mapped = await create(w, {
      statement: 'Objective C',
      objectiveId: w.objective['2026:IOB-C'],
    });
    const noObjective = await create(w, { statement: 'No objective' });
    const before = {
      full: await stateOf(full.kpiYearId),
      unmatched: await stateOf(unmatched.kpiYearId),
      mapped: await stateOf(mapped.kpiYearId),
      noObjective: await stateOf(noObjective.kpiYearId),
    };

    const result = await service.carryForward(w.portfolioId, 2026);
    expect(result).toEqual({
      portfolioId: w.portfolioId,
      fromYear: 2026,
      toYear: 2027,
      copied: 4,
      withoutObjective: 1,
    });

    // 2026 unchanged, row by row and child by child.
    expect(await stateOf(full.kpiYearId)).toEqual(before.full);
    expect(await stateOf(unmatched.kpiYearId)).toEqual(before.unmatched);
    expect(await stateOf(mapped.kpiYearId)).toEqual(before.mapped);
    expect(await stateOf(noObjective.kpiYearId)).toEqual(before.noObjective);
    expect(await yearCount(w, 2026)).toBe(4);
    expect(await yearCount(w, 2027)).toBe(4);

    const f = await yearRowOf(w, full.kpiId, 2027);
    expect(f).toMatchObject({
      statement: 'Full statement',
      calculation_method: 'Calculation text',
      baseline: '5',
      target_mode: 'BY_UNIT',
      data_source: 'Data source text',
      evidence: 'Evidence text',
      comments: 'Comments text',
      readiness: 'Ready text',
      legacy_owner_text: 'Legacy owner text',
    });
    expect([
      Number(f!.year),
      Number(f!.indicator_element_id),
      Number(f!.unit_value_id),
      Number(f!.direction_value_id),
      Number(f!.frequency_value_id),
      Number(f!.level_value_id),
      Number(f!.present_to_smt),
      Number(f!.joint_reporting),
      Number(f!.row_version),
    ]).toEqual([
      2027,
      w.indicatorA,
      UOM_COUNT,
      DIRECTION,
      FREQUENCY,
      LEVEL_STRATEGIC,
      1,
      1,
      1,
    ]);
    // Blank target, the 2026 target as the read-only reference (decimal text, verbatim).
    expect(f!.target_value).toBeNull();
    expect(f!.previous_target).toBe('7.0000');
    const fState = await stateOf(Number(f!.id));
    expect(
      fState.people.map((p) => [p.role, p.staff_carnet, Number(p.position)]),
    ).toEqual([
      ['OWNER', staff[0], 1],
      ['OWNER', staff[1], 2],
      ['CUSTODIAN', staff[1], 1],
    ]);
    expect(
      fState.units.map((u) => [
        Number(u.org_unit_id),
        u.unit_target,
        Number(u.position),
      ]),
    ).toEqual([
      [1, null, 1],
      [2, null, 2],
    ]);

    // Objective mapping by code (a positional mapping would send IOB-B to 2027's IOB-C).
    expect(Number(f!.objective_id)).toBe(w.objective['2027:IOB-A']);
    const u = await yearRowOf(w, unmatched.kpiId, 2027);
    expect(u!.objective_id).toBeNull();
    expect(u!.previous_target).toBe('12.0000');
    const m = await yearRowOf(w, mapped.kpiId, 2027);
    expect(Number(m!.objective_id)).toBe(w.objective['2027:IOB-C']);
    const n = await yearRowOf(w, noObjective.kpiId, 2027);
    expect(n!.objective_id).toBeNull();
    expect(n!.previous_target).toBeNull();

    // One carry_forward entry per copied KPI, in 2027, never touching 2026's history.
    const entries = (await logs(w.portfolioId)).filter(
      (l) => l.action === 'carry_forward',
    );
    expect(entries).toHaveLength(4);
    expect(entries.every((e) => e.year === 2027)).toBe(true);
    const entryOf = (kpiId: number) => {
      const found = entries.filter((e) => Number(e.kpi_id) === kpiId);
      expect(found).toHaveLength(1);
      return found[0].changes;
    };
    const fresh = (value: unknown) => ({ old: null, new: value });
    const carried = fresh(2026);
    // Every set field of the new row, as a create would log it (old = the field's empty
    // value): no targetValue (blank) and no unitTargets (all NULL); the objective is the
    // 2027 IOB-A id. Literals come from the fixture, not from the code under test.
    expect(entryOf(full.kpiId)).toEqual({
      code: fresh(full.code),
      carriedFromYear: carried,
      indicatorElementId: fresh(w.indicatorA),
      objectiveId: fresh(w.objective['2027:IOB-A']),
      statement: fresh('Full statement'),
      calculationMethod: fresh('Calculation text'),
      unitValueId: fresh(UOM_COUNT),
      directionValueId: fresh(DIRECTION),
      frequencyValueId: fresh(FREQUENCY),
      levelValueId: fresh(LEVEL_STRATEGIC),
      baseline: fresh('5'),
      targetMode: { old: 'ORGANIZATION', new: 'BY_UNIT' },
      presentToSmt: fresh(true),
      jointReporting: { old: false, new: true },
      dataSource: fresh('Data source text'),
      evidence: fresh('Evidence text'),
      comments: fresh('Comments text'),
      owners: { old: [], new: [staff[0], staff[1]] },
      custodians: { old: [], new: [staff[1]] },
      units: { old: [], new: [1, 2] },
      previousTarget: fresh(7),
      readiness: fresh('Ready text'),
      legacyOwnerText: fresh('Legacy owner text'),
    });
    // The unmatched KPI's entry has NO objectiveId, and none of the full KPI's people.
    expect(entryOf(unmatched.kpiId)).toEqual({
      code: fresh(unmatched.code),
      carriedFromYear: carried,
      indicatorElementId: fresh(w.indicatorA),
      statement: fresh('Objective B'),
      unitValueId: fresh(UOM_COUNT),
      previousTarget: fresh(12),
    });
    expect(entryOf(mapped.kpiId)).toEqual({
      code: fresh(mapped.code),
      carriedFromYear: carried,
      indicatorElementId: fresh(w.indicatorA),
      objectiveId: fresh(w.objective['2027:IOB-C']),
      statement: fresh('Objective C'),
    });
    expect(entryOf(noObjective.kpiId)).toEqual({
      code: fresh(noObjective.code),
      carriedFromYear: carried,
      indicatorElementId: fresh(w.indicatorA),
      statement: fresh('No objective'),
    });
  });

  it('R-KPI-016 / T-06 pointer: a target of 14 integer digits and 4 decimals reaches previous_target as the stored text, never through a float', async () => {
    const w = await world('CF-DECIMAL', { 2026: ['IOB-A'], 2027: ['IOB-A'] });
    const kpi = await create(w);
    await dataSource.query(
      'UPDATE institutional_kpi_years SET target_value = 12345678901234.5678 WHERE id = ?',
      [kpi.kpiYearId],
    );
    expect((await stateOf(kpi.kpiYearId)).row.target_value).toBe(
      '12345678901234.5678',
    );
    await service.carryForward(w.portfolioId, 2026);
    const copied = await yearRowOf(w, kpi.kpiId, 2027);
    expect(copied!.previous_target).toBe('12345678901234.5678');
    expect(copied!.target_value).toBeNull();
    expect((await stateOf(kpi.kpiYearId)).row.target_value).toBe(
      '12345678901234.5678',
    );
  });

  it('R-KPI-016 / IOB race: the next-year objective count holds a shared lock until commit, so an IOB of that year cannot be changed or deleted mid-copy', async () => {
    const w = await world('CF-IOB-LOCK', {
      2026: ['IOB-A', 'IOB-B'],
      2027: ['IOB-A', 'IOB-B'],
    });
    const kpi = await create(w, { objectiveId: w.objective['2026:IOB-B'] });
    const target = w.objective['2027:IOB-B'];
    const original = EntityManager.prototype.query as (
      ...a: unknown[]
    ) => Promise<unknown>;
    let attempt: number | 'acquired' | undefined;
    // Pause the transaction right before the copy writes, after every check ran.
    jest
      .spyOn(EntityManager.prototype, 'query')
      .mockImplementation(async function (
        this: EntityManager,
        sql: string,
        params?: unknown[],
      ) {
        if (
          attempt === undefined &&
          /^\s*INSERT INTO institutional_kpi_years\b/.test(sql)
        ) {
          attempt = await tryLockObjective(target);
        }
        return original.call(this, sql, params);
      } as never);
    const result = await service.carryForward(w.portfolioId, 2026);
    jest.restoreAllMocks();

    expect(attempt).toBe(1205); // ER_LOCK_WAIT_TIMEOUT: the other connection had to wait
    expect(result).toMatchObject({ copied: 1, withoutObjective: 0 });
    expect(Number((await yearRowOf(w, kpi.kpiId, 2027))!.objective_id)).toBe(
      target,
    );
    // Released at commit, not held for good.
    expect(await tryLockObjective(target)).toBe('acquired');
  });

  it('R-KPI-016 AC.2 / NFR-KPI-002: a failure after the copy was written leaves no 2027 row, no child row and no entry, and the retry succeeds', async () => {
    const w = await world('CF-ATOMIC');
    const first = await fullKpi(w);
    await create(w, { statement: 'Second' });
    await create(w, { statement: 'Third' });
    const before = await stateOf(first.kpiYearId);
    const logsBefore = await logs(w.portfolioId);

    const spy = injectLogInsertFailure();
    await expect(service.carryForward(w.portfolioId, 2026)).rejects.toThrow(
      'injected change-log failure',
    );
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();

    expect(await yearCount(w, 2027)).toBe(0);
    expect(await childCount(w, 2027)).toBe(0);
    expect(await stateOf(first.kpiYearId)).toEqual(before);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);
    await expect(
      service.carryForward(w.portfolioId, 2026),
    ).resolves.toMatchObject({ copied: 3 });
  });

  // ---------------------------------------------------------------- deadline

  it('R-KPI-017 AC.1: save, clear and read per portfolio-year; another year is unaffected; every change is audited without a KPI', async () => {
    const w = await world('DEADLINE');
    expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBeNull();

    const saved = await service.setReportingDeadline(
      w.portfolioId,
      2026,
      '  end of February 2027  ',
    );
    expect(saved).toEqual({
      portfolioId: w.portfolioId,
      year: 2026,
      reportingDeadline: 'end of February 2027',
      changed: true,
    });
    expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBe(
      'end of February 2027',
    );
    expect(await reader.getReportingDeadline(w.portfolioId, 2027)).toBeNull();

    await service.setReportingDeadline(w.portfolioId, 2027, 'March 2028');
    expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBe(
      'end of February 2027',
    );
    expect(await reader.getReportingDeadline(w.portfolioId, 2027)).toBe(
      'March 2028',
    );

    // Saving the same text writes nothing; an empty text clears the year only.
    const same = await service.setReportingDeadline(
      w.portfolioId,
      2026,
      'end of February 2027',
    );
    expect(same.changed).toBe(false);
    await service.setReportingDeadline(w.portfolioId, 2026, '   ');
    expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBeNull();
    expect(await reader.getReportingDeadline(w.portfolioId, 2027)).toBe(
      'March 2028',
    );
    expect(
      await countOf(
        'SELECT COUNT(*) AS n FROM institutional_kpi_year_settings WHERE portfolio_id = ?',
        [w.portfolioId],
      ),
    ).toBe(2);

    const stored = (await dataSource.query(
      'SELECT year, reporting_deadline FROM institutional_kpi_year_settings WHERE portfolio_id = ? ORDER BY year',
      [w.portfolioId],
    )) as Array<{ year: number; reporting_deadline: string | null }>;
    expect(stored.map((r) => [Number(r.year), r.reporting_deadline])).toEqual([
      [2026, null],
      [2027, 'March 2028'],
    ]);

    const entries = await logs(w.portfolioId);
    expect(entries.map((e) => [e.action, e.year, e.kpi_id])).toEqual([
      ['deadline', 2026, null],
      ['deadline', 2027, null],
      ['deadline', 2026, null],
    ]);
    expect(entries.map((e) => e.changes)).toEqual([
      { reportingDeadline: { old: null, new: 'end of February 2027' } },
      { reportingDeadline: { old: null, new: 'March 2028' } },
      { reportingDeadline: { old: 'end of February 2027', new: null } },
    ]);
  });

  it('R-KPI-017: more than 200 characters or a year outside the portfolio is 400 and nothing is saved', async () => {
    const w = await world('DEADLINE-BAD');
    await service.setReportingDeadline(w.portfolioId, 2026, 'kept');
    await expect(
      service.setReportingDeadline(w.portfolioId, 2026, 'x'.repeat(201)),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.setReportingDeadline(w.portfolioId, 2026, 'x'.repeat(200)),
    ).resolves.toMatchObject({ changed: true });
    await expect(
      service.setReportingDeadline(w.portfolioId, 2040, 'late'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await reader.getReportingDeadline(w.portfolioId, 2040)).toBeNull();
    expect(
      (await logs(w.portfolioId)).filter((l) => l.action === 'deadline'),
    ).toHaveLength(2);
  });

  // @akili-spec changes/kpi-reporting-year
  describe('reporting-year lock (R-KRY-004)', () => {
    it('delete: a 2026 KPI year at RY 2027 is 409 year_read_only (also with a stale version); the row, version and change log are unchanged; 2027 still deletes', async () => {
      const w = await world('RY-DEL');
      const k2026 = await create(w);
      const k2027 = await create(w, { year: 2027 });
      const before = await stateOf(k2026.kpiYearId);
      const logsBefore = await logs(w.portfolioId);
      await setReportingYear('2027');

      const fresh = await rejectionOf(service.delete(k2026.kpiYearId, 1));
      expect(fresh).toBeInstanceOf(ConflictException);
      expect(bodyOf(fresh)).toEqual(readOnlyBody(2026, 2027));
      const stale = await rejectionOf(service.delete(k2026.kpiYearId, 99));
      expect(bodyOf(stale)).toEqual(readOnlyBody(2026, 2027));

      expect(await stateOf(k2026.kpiYearId)).toEqual(before);
      expect(Number((await stateOf(k2026.kpiYearId)).row.row_version)).toBe(1);
      expect(await logs(w.portfolioId)).toEqual(logsBefore);

      await expect(service.delete(k2027.kpiYearId, 1)).resolves.toMatchObject({
        year: 2027,
      });
    });

    it('deadline: a 2026 deadline at RY 2027 is 409 and the stored text and change log are unchanged; 2027 saves; a too-long text in 2026 stays 400; the 2026 deadline still reads', async () => {
      const w = await world('RY-DEADLINE');
      await service.setReportingDeadline(w.portfolioId, 2026, 'kept');
      const logsBefore = await logs(w.portfolioId);
      await setReportingYear('2027');

      const error = await rejectionOf(
        service.setReportingDeadline(w.portfolioId, 2026, 'changed'),
      );
      expect(error).toBeInstanceOf(ConflictException);
      expect(bodyOf(error)).toEqual(readOnlyBody(2026, 2027));
      await expect(
        service.setReportingDeadline(w.portfolioId, 2026, 'x'.repeat(201)),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(await reader.getReportingDeadline(w.portfolioId, 2026)).toBe(
        'kept',
      );
      expect(await logs(w.portfolioId)).toEqual(logsBefore);

      await expect(
        service.setReportingDeadline(w.portfolioId, 2027, 'March 2028'),
      ).resolves.toMatchObject({ changed: true });
    });

    it('carry forward: 2026 -> 2027 at RY 2027 succeeds (the source year is only read)', async () => {
      const w = await world('RY-CF-OK');
      await fullKpi(w);
      await setReportingYear('2027');
      await expect(
        service.carryForward(w.portfolioId, 2026),
      ).resolves.toMatchObject({ fromYear: 2026, toYear: 2027 });
      expect(await yearCount(w, 2027)).toBe(1);
    });

    it('carry forward: 2026 -> 2027 at RY 2028 is 409 year_read_only for 2027 (not the target-not-empty rule); nothing is written', async () => {
      // The default world has IOBs for 2027 and no KPIs there, so the existing
      // 409 rules would pass: only the lock can reject this call.
      const w = await world('RY-CF-LOCK');
      const kpi = await fullKpi(w);
      const before = await stateOf(kpi.kpiYearId);
      const logsBefore = await logs(w.portfolioId);
      expect(await yearCount(w, 2027)).toBe(0);
      await setReportingYear('2028');

      const error = await rejectionOf(
        service.carryForward(w.portfolioId, 2026),
      );
      expect(error).toBeInstanceOf(ConflictException);
      expect(bodyOf(error)).toEqual(readOnlyBody(2027, 2028));
      expect(await yearCount(w, 2027)).toBe(0);
      expect(await childCount(w, 2027)).toBe(0);
      expect(await stateOf(kpi.kpiYearId)).toEqual(before);
      expect(await logs(w.portfolioId)).toEqual(logsBefore);
    });

    it('reads of a past year keep working at RY 2027 (service layer; the HTTP 200 is not reached here)', async () => {
      const w = await world('RY-READ');
      const kpi = await create(w);
      await setReportingYear('2027');
      await expect(reader.getDetail(kpi.kpiYearId)).resolves.toBeDefined();
      await expect(
        reader.getYearList(w.portfolioId, 2026),
      ).resolves.toBeDefined();
      await expect(
        reader.getHistory(w.portfolioId, 2026),
      ).resolves.toBeDefined();
      await expect(reader.readYear(w.portfolioId, 2026)).resolves.toBeDefined();
    });
  });
});
