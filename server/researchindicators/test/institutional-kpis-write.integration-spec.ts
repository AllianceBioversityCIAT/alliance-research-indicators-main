// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import {
  BadRequestException,
  ConflictException,
  Global,
  Module,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ControlListMetadataService } from '../src/domain/entities/control-lists/control-list-metadata.service';
import { InstitutionalKpisModule } from '../src/domain/entities/institutional-kpis/institutional-kpis.module';
import { KpiReadService } from '../src/domain/entities/institutional-kpis/kpi-read.service';
import { KpiReportCountRegistry } from '../src/domain/entities/institutional-kpis/kpi-report-count.registry';
import { KpiReportLookup } from '../src/domain/entities/institutional-kpis/kpi-report-lookup';
import { KpiWriteService } from '../src/domain/entities/institutional-kpis/kpi-write.service';
import { CreateKpiDto } from '../src/domain/entities/institutional-kpis/dto/create-kpi.dto';
import { UpdateKpiDto } from '../src/domain/entities/institutional-kpis/dto/update-kpi.dto';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * T-07: create and update of a KPI year on the real scratch schema
 * (R-KPI-005, 010, 014, 015 database properties, KZ-001).
 *
 * KZ-017, what this file cannot reach: it boots `InstitutionalKpisModule`
 * through the Nest container with `CurrentUserUtil` replaced, not the HTTP
 * stack, `GlobalExceptions` or `EntitiesModule` (T-11 owns those). Only
 * `__T10_` portfolios are written; seeded rows of other modules are read.
 * Jest config: `test/jest-integration.json`.
 *
 * Overlap proof for the concurrency tests: a barrier on the first read that
 * happens INSIDE the transaction (`ControlListMetadataService.forValueIds`).
 * A transaction that reaches it polls `performance_schema.data_lock_waits`;
 * a second transaction blocked on the `portfolios` lock while the first has
 * not committed is the overlap. If the first transaction never saw a waiter,
 * the test fails: two calls awaited one after the other would not show one.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LEVEL_STRATEGIC = 15;
const LEVEL_TACTICAL = 16;
const UOM_COUNT = 2;
const UOM_PERCENT = 1;

describe('KpiWriteService on the scratch schema (T-07)', () => {
  let dataSource: DataSource;
  let fixtures: StrategyFrameworkFixtures;
  let moduleRef: TestingModule;
  let service: KpiWriteService;
  let reader: KpiReadService;
  let metadata: ControlListMetadataService;
  let registry: KpiReportCountRegistry;
  let lookup: KpiReportLookup;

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
  let staff: string[] = [];

  beforeAll(async () => {
    dataSource = await createStfDataSource('institutional-kpis-write');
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
    metadata = moduleRef.get(ControlListMetadataService, { strict: false });
    registry = moduleRef.get(KpiReportCountRegistry, { strict: false });
    lookup = moduleRef.get(KpiReportLookup, { strict: false });
    const rows = (await dataSource.query(
      'SELECT carnet FROM alliance_user_staff WHERE is_active = 1 ORDER BY carnet LIMIT 3',
    )) as Array<{ carnet: string }>;
    staff = rows.map((r) => r.carnet);
  }, 120000);

  afterEach(async () => {
    jest.restoreAllMocks();
    await restoreReportingYear();
  });

  afterAll(async () => {
    try {
      await restoreReportingYear();
      const ids = fixtures?.portfolioIds ?? [];
      if (ids.length > 0) {
        const marks = ids.map(() => '?').join(', ');
        await dataSource.query(
          `DELETE FROM institutional_kpi_change_log WHERE portfolio_id IN (${marks})`,
          ids,
        );
        await dataSource.query(
          `DELETE FROM institutional_kpi_years WHERE portfolio_id IN (${marks})`,
          ids,
        );
        await dataSource.query(
          `DELETE FROM institutional_kpis WHERE portfolio_id IN (${marks})`,
          ids,
        );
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
    objective2026: number;
    objective2027: number;
  }

  const world = async (suffix: string): Promise<World> => {
    const portfolioId = await fixtures.portfolio(`KPIW-${suffix}`);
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
    const objective = async (year: number) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO institutional_objectives (portfolio_id, year, code, statement, created_at)
             VALUES (?, ?, ?, 'objective', NOW())`,
            [portfolioId, year, `IOB-${year}`],
          )
        ).insertId,
      );
    return {
      portfolioId,
      indicatorA,
      indicatorB,
      objective2026: await objective(2026),
      objective2027: await objective(2027),
    };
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

  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  /** The body as the controller's pipe leaves it, then the service (the HTTP edge minus HTTP). */
  const createViaPipe = async (w: World, over: Record<string, unknown>) =>
    service.create(
      (await pipe.transform(
        {
          portfolioId: w.portfolioId,
          year: 2026,
          indicatorElementId: w.indicatorA,
          statement: 'Statement',
          ...over,
        },
        { type: 'body', metatype: CreateKpiDto },
      )) as CreateKpiDto,
    );
  const updateViaPipe = async (id: number, over: Record<string, unknown>) =>
    service.update(
      id,
      (await pipe.transform(
        { rowVersion: 1, ...over },
        { type: 'body', metatype: UpdateKpiDto },
      )) as UpdateKpiDto,
    );

  const yearRow = async (id: number) =>
    (
      (await dataSource.query(
        'SELECT * FROM institutional_kpi_years WHERE id = ?',
        [id],
      )) as Array<Record<string, unknown>>
    )[0];
  const logs = async (portfolioId: number) =>
    (await dataSource.query(
      'SELECT kpi_id, year, action, changes FROM institutional_kpi_change_log WHERE portfolio_id = ? ORDER BY id',
      [portfolioId],
    )) as Array<{
      kpi_id: number;
      year: number;
      action: string;
      changes: Record<string, { old: unknown; new: unknown }>;
    }>;
  const smtRows = async (w: World, year: number, indicator: number) =>
    Number(
      (
        (await dataSource.query(
          'SELECT COUNT(*) AS n FROM institutional_kpi_years WHERE portfolio_id = ? AND year = ? AND indicator_element_id = ? AND present_to_smt = 1',
          [w.portfolioId, year, indicator],
        )) as Array<{ n: number }>
      )[0].n,
    );

  const lockWaiters = async (portfolioId: number): Promise<number> => {
    const [row] = await dataSource.query(
      `SELECT COUNT(*) AS n
         FROM performance_schema.data_lock_waits w
         JOIN performance_schema.data_locks blk ON blk.engine_lock_id = w.blocking_engine_lock_id
        WHERE blk.object_schema = DATABASE() AND blk.object_name = 'portfolios'
          AND blk.lock_data = ?`,
      [String(portfolioId)],
    );
    return Number(row.n);
  };

  /** Barrier inside the transaction; see the file header for what it proves. */
  const overlapBarrier = (portfolioId: number) => {
    const stats = { arrivals: 0, maxWaiters: 0 };
    const original = metadata.forValueIds.bind(metadata);
    jest.spyOn(metadata, 'forValueIds').mockImplementation(async (ids) => {
      stats.arrivals += 1;
      const deadline = Date.now() + 2500;
      while (Date.now() < deadline) {
        stats.maxWaiters = Math.max(
          stats.maxWaiters,
          await lockWaiters(portfolioId),
        );
        if (stats.maxWaiters >= 1 || stats.arrivals >= 2) break;
        await sleep(50);
      }
      return original(ids);
    });
    return stats;
  };

  // ------------------------------------------------------------------- tests

  it('R-KPI-005 AC.1: two concurrent creates overlap and get two different numbers', async () => {
    const w = await world('CONC-CREATE');
    const stats = overlapBarrier(w.portfolioId);
    const [a, b] = await Promise.all([
      create(w, { levelValueId: LEVEL_STRATEGIC }),
      create(w, { levelValueId: LEVEL_STRATEGIC }),
    ]);
    expect(stats.maxWaiters).toBeGreaterThanOrEqual(1);
    expect([a.code, b.code].sort()).toEqual(['KPI-001', 'KPI-002']);
    const rows = (await dataSource.query(
      'SELECT number FROM institutional_kpis WHERE portfolio_id = ? ORDER BY number',
      [w.portfolioId],
    )) as Array<{ number: number }>;
    expect(rows.map((r) => Number(r.number))).toEqual([1, 2]);
  });

  it('R-KPI-005 scenario Never reused: highest issued 135 -> the next KPI is KPI-136; a deleted max year does not free its number', async () => {
    const w = await world('NEVER-REUSED');
    await dataSource.query(
      "INSERT INTO institutional_kpis (portfolio_id, number, code, created_at) VALUES (?, 135, 'KPI-135', NOW())",
      [w.portfolioId],
    );
    const first = await create(w);
    expect(first.code).toBe('KPI-136');
    const second = await create(w);
    expect(second.code).toBe('KPI-137');
    await dataSource.query('DELETE FROM institutional_kpi_years WHERE id = ?', [
      second.kpiYearId,
    ]);
    const third = await create(w);
    expect(third.code).toBe('KPI-138');
    expect(third.code).not.toBe('KPI-137');
  });

  it('R-KPI-010 AC.2: two concurrent SMT updates on one indicator overlap; exactly one gets 409 and the cap holds', async () => {
    const w = await world('CONC-SMT');
    const first = await create(w, {
      levelValueId: LEVEL_STRATEGIC,
      presentToSmt: true,
    });
    const second = await create(w, { levelValueId: LEVEL_STRATEGIC });
    const third = await create(w, { levelValueId: LEVEL_STRATEGIC });
    expect(await smtRows(w, 2026, w.indicatorA)).toBe(1);
    const stats = overlapBarrier(w.portfolioId);
    const results = await Promise.allSettled([
      update(second.kpiYearId, 1, { presentToSmt: true }),
      update(third.kpiYearId, 1, { presentToSmt: true }),
    ]);
    const rejected = results.filter(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult[];
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(await smtRows(w, 2026, w.indicatorA)).toBe(2);
    expect(first.kpiYearId).toBeGreaterThan(0);
    // The overlap itself: a waiter on the portfolios lock while the first had not committed.
    expect(stats.maxWaiters).toBeGreaterThanOrEqual(1);
  });

  it('R-KPI-010 scenario Third SMT KPI: other years and other indicators are not counted', async () => {
    const w = await world('SMT-SCOPE');
    await create(w, { levelValueId: LEVEL_STRATEGIC, presentToSmt: true });
    await create(w, { levelValueId: LEVEL_STRATEGIC, presentToSmt: true });
    await expect(
      create(w, { levelValueId: LEVEL_STRATEGIC, presentToSmt: true }),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      create(w, {
        year: 2027,
        levelValueId: LEVEL_STRATEGIC,
        presentToSmt: true,
      }),
    ).resolves.toBeDefined();
    await expect(
      create(w, {
        indicatorElementId: w.indicatorB,
        levelValueId: LEVEL_STRATEGIC,
        presentToSmt: true,
      }),
    ).resolves.toBeDefined();
    expect(await smtRows(w, 2026, w.indicatorA)).toBe(2);
    expect(await smtRows(w, 2027, w.indicatorA)).toBe(1);
  });

  it('R-KPI-010 AC.1: SMT Yes with a Tactical level is 400; changing an SMT KPI to Tactical resets it to No', async () => {
    const w = await world('SMT-LEVEL');
    await expect(
      create(w, { levelValueId: LEVEL_TACTICAL, presentToSmt: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const kpi = await create(w, {
      levelValueId: LEVEL_STRATEGIC,
      presentToSmt: true,
    });
    await update(kpi.kpiYearId, 1, { levelValueId: LEVEL_TACTICAL });
    const row = await yearRow(kpi.kpiYearId);
    expect(Number(row.present_to_smt)).toBe(0);
    const log = (await logs(w.portfolioId)).pop();
    expect(log?.changes.coercions).toEqual({
      old: null,
      new: ['presentToSmt'],
    });
  });

  it('R-KPI-014 AC.1: a no-op update keeps row_version and writes no log row; a real one bumps both once', async () => {
    const w = await world('NOOP');
    const kpi = await create(w, {
      baseline: '5',
      targetValue: 12,
      unitValueId: UOM_COUNT,
    });
    const before = await logs(w.portfolioId);
    expect(before.map((l) => l.action)).toEqual(['create']);

    const noop = await update(kpi.kpiYearId, 1, {
      baseline: '5',
      targetValue: 12,
      statement: 'Statement',
    });
    // Database facts first, the returned flag last: the version and the log are the property.
    expect(Number((await yearRow(kpi.kpiYearId)).row_version)).toBe(1);
    expect(await logs(w.portfolioId)).toHaveLength(1);
    expect(noop.changed).toBe(false);

    const real = await update(kpi.kpiYearId, 1, { targetValue: 15 });
    expect(real).toMatchObject({ changed: true, rowVersion: 2 });
    expect(Number((await yearRow(kpi.kpiYearId)).row_version)).toBe(2);
    const after = await logs(w.portfolioId);
    expect(after).toHaveLength(2);
    expect(after[1].action).toBe('update');
    expect(after[1].changes).toEqual({ targetValue: { old: 12, new: 15 } });
  });

  it('R-KPI-015 AC.1: a stale version is 409 naming the user and time; nothing is saved', async () => {
    const w = await world('STALE');
    const kpi = await create(w);
    await update(kpi.kpiYearId, 1, { comments: 'first' });
    const error = await update(kpi.kpiYearId, 1, { comments: 'stale' }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ConflictException);
    const message = (
      (error as ConflictException).getResponse() as {
        message: { description: string };
      }
    ).message.description;
    expect(message).toMatch(
      /^This KPI was changed by David Felipe Casanas at \d\d:\d\d\. Reload to see their changes\.$/,
    );
    const row = await yearRow(kpi.kpiYearId);
    expect(row.comments).toBe('first');
    expect(Number(row.row_version)).toBe(2);
    await expect(
      update(kpi.kpiYearId, 2, { comments: 'fresh' }),
    ).resolves.toMatchObject({ rowVersion: 3 });
  });

  it('R-KPI-007 AC.2 / year isolation: editing or moving the 2027 year leaves 2026 untouched', async () => {
    const w = await world('YEAR-ISO');
    const kpi = await create(w, { baseline: '1' });
    await dataSource.query(
      `INSERT INTO institutional_kpi_years (kpi_id, portfolio_id, year, indicator_element_id, statement, target_mode, joint_reporting, row_version, created_at)
       VALUES (?, ?, 2027, ?, 'Statement 2027', 'ORGANIZATION', 0, 1, NOW())`,
      [kpi.kpiId, w.portfolioId, w.indicatorA],
    );
    const [{ id: id2027 }] = (await dataSource.query(
      'SELECT id FROM institutional_kpi_years WHERE kpi_id = ? AND year = 2027',
      [kpi.kpiId],
    )) as Array<{ id: number }>;
    const before = await yearRow(kpi.kpiYearId);
    await update(Number(id2027), 1, {
      indicatorElementId: w.indicatorB,
      statement: 'Changed 2027',
    });
    const after = await yearRow(kpi.kpiYearId);
    expect(after).toEqual(before);
    const moved = await yearRow(Number(id2027));
    expect(Number(moved.indicator_element_id)).toBe(w.indicatorB);
    const last = (await logs(w.portfolioId)).pop();
    expect(last).toMatchObject({ year: 2027, action: 'move' });
  });

  it('R-KPI-007: an objective of another year is 400; the same year saves', async () => {
    const w = await world('OBJ');
    await expect(
      create(w, { year: 2027, objectiveId: w.objective2026 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      create(w, { year: 2027, objectiveId: w.objective2027 }),
    ).resolves.toBeDefined();
  });

  it('R-KPI-009 AC.2: BY_UNIT stores the server sum (12), ignoring a client target of 99', async () => {
    const w = await world('SUM');
    const kpi = await create(w, {
      unitValueId: UOM_COUNT,
      targetMode: 'BY_UNIT',
      targetValue: 99,
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
        { orgUnitId: 3, unitTarget: 3 },
        { orgUnitId: 4, unitTarget: 2 },
      ],
    });
    const row = await yearRow(kpi.kpiYearId);
    expect(Number(row.target_value)).toBe(12);
    const units = (await dataSource.query(
      'SELECT org_unit_id, unit_target, position FROM institutional_kpi_year_units WHERE kpi_year_id = ? ORDER BY position',
      [kpi.kpiYearId],
    )) as Array<{ org_unit_id: number; unit_target: string; position: number }>;
    expect(
      units.map((u) => [
        Number(u.org_unit_id),
        Number(u.unit_target),
        Number(u.position),
      ]),
    ).toEqual([
      [1, 4, 1],
      [2, 3, 2],
      [3, 3, 3],
      [4, 2, 4],
    ]);
  });

  it('R-KPI-009: BY_UNIT with a percentage unit is 400; by-unit kept in storage coerces when units drop to one', async () => {
    const w = await world('MODE');
    await expect(
      create(w, {
        unitValueId: UOM_PERCENT,
        targetMode: 'BY_UNIT',
        units: [{ orgUnitId: 1 }, { orgUnitId: 2 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const kpi = await create(w, {
      unitValueId: UOM_COUNT,
      targetMode: 'BY_UNIT',
      units: [
        { orgUnitId: 1, unitTarget: 4 },
        { orgUnitId: 2, unitTarget: 3 },
      ],
    });
    await update(kpi.kpiYearId, 1, {
      units: [{ orgUnitId: 1, unitTarget: 4 }],
    });
    const row = await yearRow(kpi.kpiYearId);
    expect(row.target_mode).toBe('ORGANIZATION');
    expect(Number(row.target_value)).toBe(4);
    const last = (await logs(w.portfolioId)).pop();
    expect(last?.changes.coercions).toEqual({ old: null, new: ['targetMode'] });
  });

  it('R-KPI-011/012 AC.1: people and units are stored, replaced and reordered; bad carnets and units are 400', async () => {
    const w = await world('PEOPLE');
    const kpi = await create(w, {
      owners: [staff[0], staff[1]],
      custodians: [staff[0]],
      units: [{ orgUnitId: 5 }, { orgUnitId: 6 }],
    });
    const people = async () =>
      (await dataSource.query(
        'SELECT role, staff_carnet, position FROM institutional_kpi_year_people WHERE kpi_year_id = ? ORDER BY role, position',
        [kpi.kpiYearId],
      )) as Array<{ role: string; staff_carnet: string; position: number }>;
    expect(
      (await people()).map((p) => [p.role, p.staff_carnet, Number(p.position)]),
    ).toEqual([
      ['OWNER', staff[0], 1],
      ['OWNER', staff[1], 2],
      ['CUSTODIAN', staff[0], 1],
    ]);
    await update(kpi.kpiYearId, 1, {
      owners: [staff[1], staff[0]],
      units: [{ orgUnitId: 6 }, { orgUnitId: 5 }],
    });
    expect(
      (await people())
        .filter((p) => p.role === 'OWNER')
        .map((p) => p.staff_carnet),
    ).toEqual([staff[1], staff[0]]);
    const units = (await dataSource.query(
      'SELECT org_unit_id FROM institutional_kpi_year_units WHERE kpi_year_id = ? ORDER BY position',
      [kpi.kpiYearId],
    )) as Array<{ org_unit_id: number }>;
    expect(units.map((u) => Number(u.org_unit_id))).toEqual([6, 5]);

    await expect(
      update(kpi.kpiYearId, 2, { owners: ['NO-SUCH'] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      update(kpi.kpiYearId, 2, { owners: [staff[0], staff[0]] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      update(kpi.kpiYearId, 2, { units: [{ orgUnitId: 999999 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(Number((await yearRow(kpi.kpiYearId)).row_version)).toBe(2);
    const log = (await logs(w.portfolioId)).pop();
    expect(log?.changes.owners).toEqual({
      old: [staff[0], staff[1]],
      new: [staff[1], staff[0]],
    });
    expect(log?.changes.units).toEqual({ old: [5, 6], new: [6, 5] });
  });

  it('R-KPI-012: a stored unit outside the year structure is kept on save; a new one is rejected', async () => {
    const w = await world('STRUCTURE');
    const kpi = await create(w, { units: [{ orgUnitId: 5 }] });
    // Org version 5 is valid from 2026; a KPI year before that has no structure, so
    // simulate "stored but out of structure" by moving the stored year to 2025.
    await dataSource.query(
      'UPDATE institutional_kpi_years SET year = 2025 WHERE id = ?',
      [kpi.kpiYearId],
    );
    await dataSource.query(
      'UPDATE portfolios SET start_year = 2025 WHERE id = ?',
      [w.portfolioId],
    );
    // changes/kpi-reporting-year: the stored year is now 2025, before the scratch
    // reporting year (2026), which the lock would reject. This test is about the
    // unit structure, not the lock: put the reporting year at 2025 (restored afterEach).
    await setReportingYear('2025');
    await expect(
      update(kpi.kpiYearId, 1, { units: [{ orgUnitId: 5 }], comments: 'kept' }),
    ).resolves.toMatchObject({ changed: true });
    await expect(
      update(kpi.kpiYearId, 2, { units: [{ orgUnitId: 5 }, { orgUnitId: 6 }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const units = (await dataSource.query(
      'SELECT org_unit_id FROM institutional_kpi_year_units WHERE kpi_year_id = ?',
      [kpi.kpiYearId],
    )) as Array<{ org_unit_id: number }>;
    expect(units.map((u) => Number(u.org_unit_id))).toEqual([5]);
  });

  it('R-KPI-005: no path deletes an identity row, and a create writes one create log with every set field', async () => {
    const w = await world('LOG');
    const kpi = await create(w, {
      baseline: '7',
      unitValueId: UOM_COUNT,
      owners: [staff[0]],
    });
    const [log] = await logs(w.portfolioId);
    expect(log).toMatchObject({ action: 'create', year: 2026 });
    expect(Number(log.kpi_id)).toBe(kpi.kpiId);
    expect(Object.keys(log.changes).sort()).toEqual(
      [
        'baseline',
        'code',
        'indicatorElementId',
        'owners',
        'statement',
        'unitValueId',
      ].sort(),
    );
  });

  it('T-07 rework: an explicit null on a non-nullable field is 400 and writes nothing', async () => {
    const w = await world('NULLS');
    const kpi = await create(w, { owners: [staff[0]] });
    for (const key of ['targetMode', 'owners', 'custodians', 'units']) {
      await expect(
        updateViaPipe(kpi.kpiYearId, { [key]: null }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(createViaPipe(w, { [key]: null })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    const row = await yearRow(kpi.kpiYearId);
    expect(row.target_mode).toBe('ORGANIZATION');
    expect(Number(row.row_version)).toBe(1);
    expect(await logs(w.portfolioId)).toHaveLength(1);
  });

  it('T-07 rework: a target with more than 4 decimals and no unit of measure is 400, not a phantom change', async () => {
    const w = await world('PHANTOM');
    const kpi = await create(w, { targetValue: 12 });
    await expect(
      updateViaPipe(kpi.kpiYearId, { targetValue: 12.00001 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      createViaPipe(w, { targetValue: 12.00001 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    const row = await yearRow(kpi.kpiYearId);
    expect(Number(row.row_version)).toBe(1);
    expect(Number(row.target_value)).toBe(12);
    const all = await logs(w.portfolioId);
    expect(all).toHaveLength(1);
    expect(all[0].action).toBe('create');
  });

  // @akili-spec changes/kpi-reporting-year
  it('R-KRY-004: at RY 2027 an update or create in 2026 is 409 year_read_only and NOTHING is written (row, version, change log); 2027 still saves; 2026 reads stay open', async () => {
    const w = await world('RY-LOCK');
    const k2026 = await create(w);
    const k2027 = await create(w, {
      year: 2027,
      objectiveId: w.objective2027,
    });
    const rowBefore = await yearRow(k2026.kpiYearId);
    const logsBefore = await logs(w.portfolioId);
    const count = async (table: string) =>
      Number(
        (
          (await dataSource.query(
            `SELECT COUNT(*) AS n FROM ${table} WHERE portfolio_id = ?`,
            [w.portfolioId],
          )) as Array<{ n: number }>
        )[0].n,
      );
    const kpisBefore = await count('institutional_kpis');
    const yearsBefore = await count('institutional_kpi_years');

    await setReportingYear('2027');

    const updated = await update(k2026.kpiYearId, 1, {
      comments: 'blocked',
    }).catch((e: unknown) => e);
    expect(updated).toBeInstanceOf(ConflictException);
    expect(
      (
        (updated as ConflictException).getResponse() as {
          message: Record<string, unknown>;
        }
      ).message,
    ).toEqual({
      description:
        '2026 is read-only: years before the reporting year (2027) cannot be changed.',
      rule: 'year_read_only',
      year: 2026,
      reportingYear: 2027,
    });
    // A stale version in the past year is still the read-only message (D-KRY-3).
    const stale = await update(k2026.kpiYearId, 99, {
      comments: 'stale',
    }).catch((e: unknown) => e);
    expect(
      (
        (stale as ConflictException).getResponse() as {
          message: { rule?: string };
        }
      ).message.rule,
    ).toBe('year_read_only');
    const created = await create(w, { statement: 'late' }).catch(
      (e: unknown) => e,
    );
    expect(created).toBeInstanceOf(ConflictException);

    // Read back: the edited field, the version, the whole row, the log, the counts.
    const rowAfter = await yearRow(k2026.kpiYearId);
    expect(rowAfter.comments).toBe(rowBefore.comments);
    expect(Number(rowAfter.row_version)).toBe(1);
    expect(rowAfter).toEqual(rowBefore);
    expect(await logs(w.portfolioId)).toEqual(logsBefore);
    expect(await count('institutional_kpis')).toBe(kpisBefore);
    expect(await count('institutional_kpi_years')).toBe(yearsBefore);

    // Reporting year and planning years stay writable.
    await expect(
      update(k2027.kpiYearId, 1, { comments: 'ok' }),
    ).resolves.toMatchObject({ rowVersion: 2 });
    await expect(create(w, { year: 2028 })).resolves.toMatchObject({
      changed: true,
    });

    // Reads of the past year keep working (service layer; the HTTP 200 is not reached here).
    await expect(reader.getDetail(k2026.kpiYearId)).resolves.toBeDefined();
    await expect(
      reader.getYearList(w.portfolioId, 2026),
    ).resolves.toBeDefined();
    await expect(reader.getHistory(w.portfolioId, 2026)).resolves.toBeDefined();
    await expect(reader.readYear(w.portfolioId, 2026)).resolves.toBeDefined();
  });

  // ------------------------------------------- kpi-reporting T-07 (R-RPT-001, R-RPT-016)
  // KZ-017, what this block cannot reach: the HTTP edge (guards, pipes, the 409
  // envelope) is the controller spec and the app-boot e2e; the reporting module's
  // own provider is T-08, so the count seam and the report lookup are stubbed
  // with `jest.spyOn` (restored in afterEach). Stored state is asserted by SELECT.
  const DIRECTION_INCREASE = 8;
  const FREQUENCY_ANNUAL = 14;

  /** A KPI year with every completeness item present and ONE unit in the 2026 structure (org unit 5). */
  const completeKpi = (w: World, over: Record<string, unknown> = {}) =>
    create(w, {
      objectiveId: w.objective2026,
      unitValueId: UOM_COUNT,
      directionValueId: DIRECTION_INCREASE,
      frequencyValueId: FREQUENCY_ANNUAL,
      levelValueId: LEVEL_STRATEGIC,
      baseline: '10',
      targetValue: 20,
      presentToSmt: false,
      owners: [staff[0]],
      custodians: [staff[1]],
      units: [{ orgUnitId: 5 }],
      ...over,
    });
  const statusOf = async (id: number) => {
    const row = await yearRow(id);
    return { status: row.status, version: Number(row.row_version) };
  };
  const logActions = async (portfolioId: number) =>
    (await logs(portfolioId)).map((l) => l.action);

  it('R-RPT-001: a new KPI year is DRAFT; a complete one publishes (status, version +1 and one publish log row by SELECT)', async () => {
    const w = await world('RPT-PUBLISH');
    const kpi = await completeKpi(w);
    expect(await statusOf(kpi.kpiYearId)).toEqual({
      status: 'DRAFT',
      version: 1,
    });

    const result = await service.publish(kpi.kpiYearId, 1);

    expect(result).toMatchObject({ rowVersion: 2, changed: true });
    expect(await statusOf(kpi.kpiYearId)).toEqual({
      status: 'PUBLISHED',
      version: 2,
    });
    const log = (await logs(w.portfolioId)).filter(
      (l) => l.action === 'publish',
    );
    expect(log).toHaveLength(1);
    expect(log[0].changes).toEqual({
      status: { old: 'DRAFT', new: 'PUBLISHED' },
    });
    expect(Number(log[0].kpi_id)).toBe(kpi.kpiId);
    expect(Number(log[0].year)).toBe(2026);
  });

  it('R-RPT-001 scenario Publish: an incomplete KPI year is 409 listing the items; the row stays DRAFT at the same version and no publish row is written', async () => {
    const w = await world('RPT-INCOMPLETE');
    const kpi = await create(w);
    const error = await service.publish(kpi.kpiYearId, 1).then(
      () => null,
      (e: unknown) => e as ConflictException,
    );
    expect(error).toBeInstanceOf(ConflictException);
    const message = (error.getResponse() as { message: { missing: string[] } })
      .message;
    expect(message.missing).toEqual([
      'objective',
      'unit of measure',
      'baseline',
      '2026 target',
      'direction',
      'frequency',
      'KPI owner',
      'KPI custodian',
      'KPI level',
      'To present to SMT',
      'contributing unit',
    ]);
    expect(await statusOf(kpi.kpiYearId)).toEqual({
      status: 'DRAFT',
      version: 1,
    });
    expect(await logActions(w.portfolioId)).toEqual(['create']);
  });

  it('R-RPT-001 AC.3: an edit that would leave a PUBLISHED KPI year incomplete is 409 and nothing is saved; a complete edit saves and the year stays PUBLISHED', async () => {
    const w = await world('RPT-EDIT');
    const kpi = await completeKpi(w);
    await service.publish(kpi.kpiYearId, 1);

    const error = await update(kpi.kpiYearId, 2, { baseline: null }).then(
      () => null,
      (e: unknown) => e as ConflictException,
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(
      (error.getResponse() as { message: { missing: string[] } }).message
        .missing,
    ).toEqual(['baseline']);
    const stored = await yearRow(kpi.kpiYearId);
    expect(stored.baseline).toBe('10');
    expect(stored.status).toBe('PUBLISHED');
    expect(Number(stored.row_version)).toBe(2);
    expect(await logActions(w.portfolioId)).toEqual(['create', 'publish']);

    await expect(
      update(kpi.kpiYearId, 2, { baseline: '30' }),
    ).resolves.toMatchObject({ changed: true });
    const after = await yearRow(kpi.kpiYearId);
    expect(after.baseline).toBe('30');
    expect(after.status).toBe('PUBLISHED');
  });

  it('R-RPT-001: Back to draft with no report is 200 (DRAFT, one unpublish log row); with one report it is 409 naming the count and the row, the version and the log are unchanged', async () => {
    const w = await world('RPT-UNPUBLISH');
    const blocked = await completeKpi(w);
    const free = await completeKpi(w);
    await service.publish(blocked.kpiYearId, 1);
    await service.publish(free.kpiYearId, 1);
    // The stub keys on the KPI-year id: one report for `blocked` only.
    jest.spyOn(registry, 'countByKpiYearIds').mockImplementation(async (ids) =>
      Object.fromEntries(
        ids.map((id) => [
          id,
          {
            reports: id === blocked.kpiYearId ? 1 : 0,
            sharedContributions: 0,
          },
        ]),
      ),
    );

    const error = await service.unpublish(blocked.kpiYearId, 2).then(
      () => null,
      (e: unknown) => e as ConflictException,
    );
    expect(error).toBeInstanceOf(ConflictException);
    expect(
      (error.getResponse() as { message: { description: string } }).message
        .description,
    ).toMatch(/^1 report exists for this KPI in 2026\./);
    expect(await statusOf(blocked.kpiYearId)).toEqual({
      status: 'PUBLISHED',
      version: 2,
    });

    await expect(service.unpublish(free.kpiYearId, 2)).resolves.toMatchObject({
      rowVersion: 3,
    });
    expect(await statusOf(free.kpiYearId)).toEqual({
      status: 'DRAFT',
      version: 3,
    });
    const unpublished = (await logs(w.portfolioId)).filter(
      (l) => l.action === 'unpublish',
    );
    expect(unpublished).toHaveLength(1);
    expect(Number(unpublished[0].kpi_id)).toBe(free.kpiId);
    expect(unpublished[0].changes).toEqual({
      status: { old: 'PUBLISHED', new: 'DRAFT' },
    });
  });

  it('R-RPT-016 AC.1: removing a unit with a Draft or Submitted report is 409 naming unit and status and the stored units are unchanged; a Not started unit is removable', async () => {
    const w = await world('RPT-UNIT');
    const kpi = await completeKpi(w, {
      units: [{ orgUnitId: 5 }, { orgUnitId: 6 }],
    });
    const spy = jest
      .spyOn(lookup, 'findByKpiYearUnits')
      .mockImplementation(async (kpiYearId, orgUnitIds) =>
        kpiYearId === kpi.kpiYearId && orgUnitIds.includes(6)
          ? [{ orgUnitId: 6, status: 'SUBMITTED' }]
          : [],
      );
    const storedUnits = async () =>
      (
        (await dataSource.query(
          'SELECT org_unit_id FROM institutional_kpi_year_units WHERE kpi_year_id = ? ORDER BY position',
          [kpi.kpiYearId],
        )) as Array<{ org_unit_id: number }>
      ).map((u) => Number(u.org_unit_id));

    const error = await update(kpi.kpiYearId, 1, {
      units: [{ orgUnitId: 5 }],
    }).then(
      () => null,
      (e: unknown) => e as ConflictException,
    );
    expect(error).toBeInstanceOf(ConflictException);
    const message = (
      error.getResponse() as {
        message: { description: string; units: Array<{ status: string }> };
      }
    ).message;
    expect(message.description).toMatch(
      /has a Submitted report for this KPI in 2026\./,
    );
    expect(message.units.map((u) => u.status)).toEqual(['SUBMITTED']);
    expect(spy).toHaveBeenCalledWith(kpi.kpiYearId, [6]);
    expect(await storedUnits()).toEqual([5, 6]);
    expect((await statusOf(kpi.kpiYearId)).version).toBe(1);

    // Unit 5 has no report: removable.
    await expect(
      update(kpi.kpiYearId, 1, { units: [{ orgUnitId: 6 }] }),
    ).resolves.toMatchObject({ changed: true });
    expect(await storedUnits()).toEqual([6]);
  });

  it('R-RPT-001 / lock order: a publish and an edit of the same KPI year racing each other both finish, exactly one wins, and the loser is a version 409, never a deadlock', async () => {
    const w = await world('RPT-RACE');
    const kpi = await completeKpi(w);
    const results = await Promise.allSettled([
      service.publish(kpi.kpiYearId, 1),
      update(kpi.kpiYearId, 1, { comments: 'race' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    expect((rejected.reason as ConflictException).getResponse()).toMatchObject({
      message: { field: 'rowVersion' },
    });
  });
});
