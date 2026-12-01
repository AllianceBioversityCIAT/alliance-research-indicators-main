// @akili-spec institutional-performance/institutional-indicators
import 'reflect-metadata';
import 'dotenv/config';
import { ConflictException } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { ControlListUsageRegistry } from '../src/domain/entities/control-lists/control-list-usage.registry';
import { ControlListsService } from '../src/domain/entities/control-lists/control-lists.service';
import { KpiControlListUsageProvider } from '../src/domain/entities/institutional-kpis/usage/kpi-control-list-usage.provider';
import { OrgStructureReadService } from '../src/domain/entities/organizational-structure/org-structure-read.service';
import { OrgStructureService } from '../src/domain/entities/organizational-structure/organizational-structure.service';
import { FrameworkUsageRegistry } from '../src/domain/entities/strategy-framework/framework-usage.registry';
import { StrategyFrameworkService } from '../src/domain/entities/strategy-framework/strategy-framework.service';
import {
  bootKpiModule,
  deleteKpiRows,
  DIRECTION,
  FREQUENCY,
  LEVEL_STRATEGIC,
  UOM_COUNT,
} from './support/kpi-read-fixtures';
import { OrgFixtures } from './support/org-structure-fixtures';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * T-10: the three usage providers of the institutional KPIs, driven through
 * the REAL consumer services on database rows (R-KPI-020; KZ-001): framework
 * delete, Control Lists value delete, org unit delete and linked data. The
 * counts are never asserted on a mocked registry.
 *
 * KZ-017, what this file cannot reach: it boots `InstitutionalKpisModule`
 * through the Nest container with `CurrentUserUtil` replaced, so there is no
 * HTTP stack, `GlobalExceptions` or `EntitiesModule` (T-11). The `409` bodies
 * are read off the thrown `ConflictException`, not off a wire response. Jest
 * config: `test/jest-integration.json`. Rows written: `__T10_` portfolios,
 * `__T10K_` org units and two scratch values of `kpi.unit_of_measure`.
 */
describe('KPI usage providers into Framework, Control Lists and Org units (T-10)', () => {
  let dataSource: DataSource;
  let fixtures: StrategyFrameworkFixtures;
  let orgFixtures: OrgFixtures;
  let moduleRef: TestingModule;
  let framework: StrategyFrameworkService;
  let frameworkUsage: FrameworkUsageRegistry;
  let controlLists: ControlListsService;
  let controlListUsage: ControlListUsageRegistry;
  let orgService: OrgStructureService;
  let orgRead: OrgStructureReadService;
  const scratchValues: number[] = [];
  let number = 0;

  beforeAll(async () => {
    dataSource = await createStfDataSource('institutional-kpis-usage');
    fixtures = new StrategyFrameworkFixtures(dataSource);
    orgFixtures = new OrgFixtures(dataSource, '__T10K_');
    moduleRef = await bootKpiModule(dataSource);
    const get = <T>(token: new (...args: never[]) => T): T =>
      moduleRef.get(token, { strict: false });
    // The consumer services are request-scoped through CurrentUserUtil, so
    // they are resolved; the registries are singletons.
    const resolve = <T>(token: new (...args: never[]) => T): Promise<T> =>
      moduleRef.resolve(token, undefined, { strict: false });
    framework = await resolve(StrategyFrameworkService);
    frameworkUsage = get(FrameworkUsageRegistry);
    controlLists = await resolve(ControlListsService);
    controlListUsage = get(ControlListUsageRegistry);
    orgService = await resolve(OrgStructureService);
    orgRead = await resolve(OrgStructureReadService);
  }, 120000);

  afterAll(async () => {
    try {
      await deleteKpiRows(dataSource, fixtures?.portfolioIds ?? []);
      if (scratchValues.length > 0) {
        await dataSource.query(
          `DELETE FROM control_list_values WHERE id IN (${scratchValues.map(() => '?').join(',')})`,
          scratchValues,
        );
      }
      await orgFixtures?.cleanup();
      await fixtures?.cleanup();
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  // ---------------------------------------------------------------- fixtures

  interface World {
    portfolioId: number;
    area: number;
    dimension1: number;
    dimension2: number;
    indicator1: number; // under dimension1
    indicator2: number; // under dimension1
    indicator3: number; // under dimension2
    unused: number; // indicator without KPIs
    objective: number;
    unusedObjective: number;
  }

  /** area -> two dimensions -> indicators (3 levels, the third is the indicator level). */
  const world = async (suffix: string): Promise<World> => {
    const portfolioId = await fixtures.portfolio(`KPIU-${suffix}`);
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
    const l2 = await level(2, 0);
    const l3 = await level(3, 1);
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
    const area = await element(l1, null, '1');
    const dimension1 = await element(l2, area, '1.1');
    const dimension2 = await element(l2, area, '1.2');
    const indicator1 = await element(l3, dimension1, '1.1.1');
    const indicator2 = await element(l3, dimension1, '1.1.2');
    const indicator3 = await element(l3, dimension2, '1.2.1');
    const unused = await element(l3, dimension2, '1.2.2');
    const objective = async (code: string) =>
      Number(
        (
          await dataSource.query(
            `INSERT INTO institutional_objectives (portfolio_id, year, code, statement, created_at)
             VALUES (?, 2026, ?, 'objective', NOW())`,
            [portfolioId, code],
          )
        ).insertId,
      );
    return {
      portfolioId,
      area,
      dimension1,
      dimension2,
      indicator1,
      indicator2,
      indicator3,
      unused,
      objective: await objective('IOB-A'),
      unusedObjective: await objective('IOB-B'),
    };
  };

  interface YearSeed {
    indicator: number;
    objective?: number;
    unitValueId?: number;
    orgUnits?: number[];
  }

  /** One KPI with one year (2026), raw SQL: a fixture, not the write path. */
  const kpiYear = async (w: World, seed: YearSeed): Promise<number> => {
    number += 1;
    const kpi = Number(
      (
        await dataSource.query(
          `INSERT INTO institutional_kpis (portfolio_id, number, code, created_at, is_active)
           VALUES (?, ?, ?, NOW(), 1)`,
          [w.portfolioId, number, `KPI-T10-${number}`],
        )
      ).insertId,
    );
    const year = Number(
      (
        await dataSource.query(
          `INSERT INTO institutional_kpi_years
             (kpi_id, portfolio_id, year, indicator_element_id, objective_id, statement,
              unit_value_id, direction_value_id, frequency_value_id, level_value_id,
              row_version, created_at, is_active)
           VALUES (?, ?, 2026, ?, ?, 'statement', ?, ?, ?, ?, 1, NOW(), 1)`,
          [
            kpi,
            w.portfolioId,
            seed.indicator,
            seed.objective ?? null,
            seed.unitValueId ?? UOM_COUNT,
            DIRECTION,
            FREQUENCY,
            LEVEL_STRATEGIC,
          ],
        )
      ).insertId,
    );
    for (const [position, orgUnitId] of (seed.orgUnits ?? []).entries()) {
      await dataSource.query(
        `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, unit_target, position, created_at, is_active)
         VALUES (?, ?, NULL, ?, NOW(), 1)`,
        [year, orgUnitId, position],
      );
    }
    return year;
  };

  const conflictOf = async (
    run: () => Promise<unknown>,
  ): Promise<{
    status: number;
    description: string;
    blockers: Array<{ reason: string; count: number }>;
  }> => {
    try {
      await run();
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      const body = (error as ConflictException).getResponse() as {
        message: {
          description: string;
          blockers?: Array<{ reason: string; count: number }>;
        };
      };
      return {
        status: (error as ConflictException).getStatus(),
        description: body.message.description,
        blockers: body.message.blockers ?? [],
      };
    }
    throw new Error('expected a 409, the call succeeded');
  };

  const rowCount = async (sql: string, id: number): Promise<number> =>
    Number(((await dataSource.query(sql, [id])) as [{ n: number }])[0].n);

  // ------------------------------------------------------------- framework

  it('rolls KPI years up the three-level tree by summing, not by taking the largest (AC.1, P-2)', async () => {
    const w = await world('rollup');
    await kpiYear(w, { indicator: w.indicator1 });
    await kpiYear(w, { indicator: w.indicator1 });
    await kpiYear(w, { indicator: w.indicator2 });
    for (let i = 0; i < 4; i += 1) {
      await kpiYear(w, { indicator: w.indicator3 });
    }

    const ids = [
      w.area,
      w.dimension1,
      w.dimension2,
      w.indicator1,
      w.indicator2,
      w.indicator3,
      w.unused,
    ];
    const rows = await frameworkUsage.countElements(ids);
    const kpis = rows.find((row) => row.label === 'KPIs');

    // dimension1 = 2 + 1 = 3 (a max would give 2); area = 3 + 4 = 7.
    expect(kpis.counts).toEqual({
      [w.area]: 7,
      [w.dimension1]: 3,
      [w.dimension2]: 4,
      [w.indicator1]: 2,
      [w.indicator2]: 1,
      [w.indicator3]: 4,
      [w.unused]: 0,
    });
  });

  it('refuses to delete an indicator with KPIs with a 409 naming KPIs, and deletes one without (AC.1)', async () => {
    const w = await world('indicator');
    await kpiYear(w, { indicator: w.indicator3 });

    const refusal = await conflictOf(() =>
      framework.deleteElement(w.indicator3),
    );

    expect(refusal.status).toBe(409);
    expect(refusal.description).toContain('KPIs');
    expect(refusal.blockers).toEqual([
      expect.objectContaining({ reason: 'KPIs', count: 1 }),
    ]);
    expect(
      await rowCount(
        'SELECT COUNT(*) AS n FROM framework_elements WHERE id = ?',
        w.indicator3,
      ),
    ).toBe(1);

    await framework.deleteElement(w.unused);
    expect(
      await rowCount(
        'SELECT COUNT(*) AS n FROM framework_elements WHERE id = ?',
        w.unused,
      ),
    ).toBe(0);
  });

  it('refuses to delete an IOB with KPIs with a 409 and deletes one without (AC.1)', async () => {
    const w = await world('iob');
    await kpiYear(w, { indicator: w.indicator1, objective: w.objective });

    const refusal = await conflictOf(() =>
      framework.deleteObjective(w.objective),
    );

    expect(refusal.status).toBe(409);
    expect(refusal.blockers).toEqual([
      expect.objectContaining({ reason: 'KPIs', count: 1 }),
    ]);
    expect(
      await rowCount(
        'SELECT COUNT(*) AS n FROM institutional_objectives WHERE id = ?',
        w.objective,
      ),
    ).toBe(1);

    await framework.deleteObjective(w.unusedObjective);
    expect(
      await rowCount(
        'SELECT COUNT(*) AS n FROM institutional_objectives WHERE id = ?',
        w.unusedObjective,
      ),
    ).toBe(0);
  });

  // ---------------------------------------------------------- control lists

  const scratchUnitValue = async (code: string): Promise<number> => {
    const [list] = (await dataSource.query(
      `SELECT id FROM control_lists WHERE list_key = 'kpi.unit_of_measure'`,
    )) as Array<{ id: number }>;
    const id = Number(
      (
        await dataSource.query(
          `INSERT INTO control_list_values (list_id, code, value, display_order, is_active, created_at)
           VALUES (?, ?, ?, 900, 1, NOW())`,
          [list.id, code, `T10 ${code}`],
        )
      ).insertId,
    );
    scratchValues.push(id);
    return id;
  };

  it('refuses to delete a used unit of measure with a 409 proposing deactivation, and deletes an unused one (AC.2)', async () => {
    const w = await world('uom');
    const used = await scratchUnitValue(`T10U${Date.now()}A`);
    const unused = await scratchUnitValue(`T10U${Date.now()}B`);
    await kpiYear(w, { indicator: w.indicator1, unitValueId: used });

    const refusal = await conflictOf(() => controlLists.removeValue(used));

    expect(refusal.status).toBe(409);
    expect(refusal.description).toContain('referenced by 1 record(s)');
    expect(refusal.description).toContain('deactivate it instead');

    await controlLists.removeValue(unused);
    expect(
      await rowCount(
        'SELECT COUNT(*) AS n FROM control_list_values WHERE id = ?',
        unused,
      ),
    ).toBe(0);
    expect(
      await rowCount(
        'SELECT COUNT(*) AS n FROM control_list_values WHERE id = ?',
        used,
      ),
    ).toBe(1);
  });

  it('counts the Control Lists provider once after the module initialises twice (P-4)', async () => {
    const w = await world('twice');
    const value = await scratchUnitValue(`T10U${Date.now()}C`);
    await kpiYear(w, { indicator: w.indicator1, unitValueId: value });
    const provider = moduleRef.get(KpiControlListUsageProvider, {
      strict: false,
    });

    provider.onModuleInit();
    provider.onModuleInit();

    expect(
      controlListUsage
        .getConsumerNamesForKey('kpi.unit_of_measure')
        .filter((name) => name === 'KPI setup'),
    ).toHaveLength(1);
    expect(await controlListUsage.getInUseCount(value)).toBe(1);
  });

  // -------------------------------------------------------------- org units

  it('names KPI setup in the usage breakdown and blocks the delete of a unit used by a KPI year (AC.3)', async () => {
    const w = await world('org');
    const used = await orgFixtures.unit('U1', [
      { from: 2099, to: null, name: 'Used' },
    ]);
    const free = await orgFixtures.unit('U2', [
      { from: 2099, to: null, name: 'Free' },
    ]);
    await kpiYear(w, { indicator: w.indicator1, orgUnits: [used] });
    await kpiYear(w, { indicator: w.indicator2, orgUnits: [used] });

    const linked = await orgRead.getLinkedData(used);

    expect(linked.consumers).toEqual([{ consumer: 'KPI setup', count: 2 }]);
    expect((await orgRead.getLinkedData(free)).consumers).toEqual([]);

    const refusal = await conflictOf(() => orgService.remove(used, {}));
    expect(refusal.description).toContain('KPI setup: 2');
    expect(
      await rowCount('SELECT COUNT(*) AS n FROM org_units WHERE id = ?', used),
    ).toBe(1);

    await orgService.remove(free, {});
    expect(
      await rowCount('SELECT COUNT(*) AS n FROM org_units WHERE id = ?', free),
    ).toBe(0);
  });

  it('stops counting a KPI year once its row is deleted (live rows only, Q-JD-1)', async () => {
    const w = await world('live');
    const unit = await orgFixtures.unit('U3', [
      { from: 2099, to: null, name: 'Live' },
    ]);
    const year = await kpiYear(w, {
      indicator: w.indicator1,
      orgUnits: [unit],
    });
    expect((await orgRead.getLinkedData(unit)).consumers).toHaveLength(1);

    await dataSource.query(
      'DELETE FROM institutional_kpi_year_units WHERE kpi_year_id = ?',
      [year],
    );
    await dataSource.query('DELETE FROM institutional_kpi_years WHERE id = ?', [
      year,
    ]);

    expect((await orgRead.getLinkedData(unit)).consumers).toEqual([]);
  });
});
