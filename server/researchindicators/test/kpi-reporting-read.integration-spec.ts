// @akili-spec institutional-performance/kpi-reporting
import 'reflect-metadata';
import 'dotenv/config';
import { Global, HttpException, Module } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { KpiReportingYearResolver } from '../src/domain/entities/institutional-kpis/kpi-reporting-year.resolver';
import { KpiReportingModule } from '../src/domain/entities/kpi-reporting/kpi-reporting.module';
import { ReportReadService } from '../src/domain/entities/kpi-reporting/report-read.service';
import { SecRolesEnum } from '../src/domain/shared/enum/sec_role.enum';
import { RequestUser } from '../src/domain/shared/global-dto/request-with-user.dto';
import { SetUpInterceptor } from '../src/domain/shared/Interceptors/setup.interceptor';
import { CurrentUserUtil } from '../src/domain/shared/utils/current-user.util';
import { OrgFixtures } from './support/org-structure-fixtures';
import {
  createStfDataSource,
  StrategyFrameworkFixtures,
} from './support/strategy-framework-fixtures';

/**
 * kpi-reporting T-09: the read service (R0 context, R1 home, R2 KPI page, R6
 * dashboard read) on the REAL local scratch MySQL (`ARI_TEST_MYSQL_*`, refused
 * unless local). Assertions are on what the service returns for rows this
 * suite inserted; no assertion is on a call sequence.
 *
 * KZ-017, what this file cannot reach:
 *  - there is no controller: a "409"/"404" is the exception the service throws,
 *    and `GET /context|/|/:id|/read` routing, guards and the envelope are T-10;
 *  - the reporting YEAR is a stub of `KpiReportingYearResolver` (the scratch
 *    `app_config` says 2026, which the seed portfolio and 72 seed KPI-years
 *    cover); the real resolver's parsing is its own spec. The SWITCH is the
 *    real `app_config` row, set per test and restored;
 *  - the caller is a `RequestUser` literal (no JWT, no profile simulation);
 *  - a `HomeRow`'s filters/sorting are the client's (design 8.1): the "any unit
 *    has the status" rule is checked on the chips the server returns, not on a
 *    server filter, because R1 has none;
 *  - increments I2 to I4 (shared-with, evidence, STAR) do not exist, and no
 *    KPI-year here has an objective, owner or custodian, so those child-4 fields
 *    are shown empty and are not asserted beyond that;
 *  - the SQL the home read sent is captured from `DataSource.query`; queries the
 *    org-structure service sends through its repositories are not in that capture.
 *
 * Isolation (T-02 forward pointer): this suite creates its OWN portfolios,
 * KPIs, KPI-years, org units, staff and users (prefix `__KR9_`, sec_users
 * 9_109_000_xxx) and deletes exactly those ids in `afterAll`. The one shared
 * row is `KPI.REPORTING_OPEN` (saved, set per test, restored).
 */

const PREFIX = '__KR9_';
const USER_BASE = 9109000000;
const UOM_PERCENT = 1;
const UOM_COUNT = 2;
const UOM_DAYS = 3;
const UOM_YES_NO = 7;
const DIR_INCREASE = 8;
const DIR_DECREASE = 9;
const LEVEL_STRATEGIC = 15;
const YEAR = 2034;

type Row = Record<string, any>;

describe('ReportReadService on the scratch schema (kpi-reporting T-09)', () => {
  let dataSource: DataSource;
  let moduleRef: TestingModule;
  let service: ReportReadService;
  let org: OrgFixtures;
  let sf: StrategyFrameworkFixtures;

  let portfolioId: number;
  let indicatorId: number;
  let unitA: number;
  let unitB: number;
  let unitC: number;
  let nextKpiNumber = 1;
  const kpiYearIds: number[] = [];
  const kpiIds: number[] = [];
  const userIds: number[] = [];
  const settingPortfolios: number[] = [];

  /** The stub of `KpiReportingYearResolver`: tests move it. */
  let stubYear: number | null = YEAR;

  const OPEN_KEY = 'KPI.REPORTING_OPEN';
  let openOriginal: { simple_value: string | null; is_active: number } | null =
    null;

  const user = (suffix: number, roles: number[]): RequestUser => ({
    sec_user_id: USER_BASE + suffix,
    roles,
  });
  const dirA = user(1, [SecRolesEnum.CONTRIBUTOR]);
  const dirB = user(2, [SecRolesEnum.CONTRIBUTOR]);
  const dual = user(3, [SecRolesEnum.CONTRIBUTOR]); // delegate of B and C
  const outsider = user(4, [SecRolesEnum.CONTRIBUTOR]);
  const noCarnet = user(5, [SecRolesEnum.CONTRIBUTOR]);
  const odsAdmin = user(6, [SecRolesEnum.ODS_ADMIN]); // no unit
  const odsDelegate = user(7, [SecRolesEnum.ODS_ADMIN]); // also delegate of B
  const sysAdmin = user(8, [SecRolesEnum.SYSTEM_ADMIN]);

  const setSwitch = async (value: string): Promise<void> => {
    await dataSource.query(
      'UPDATE app_config SET simple_value = ?, is_active = 1 WHERE `key` = ?',
      [value, OPEN_KEY],
    );
  };

  const secUser = async (
    suffix: number,
    carnet: string | null,
    first: string,
    last: string,
  ) => {
    const id = USER_BASE + suffix;
    await dataSource.query(
      `INSERT INTO sec_users (sec_user_id, first_name, last_name, email, carnet, created_at)
       VALUES (?, ?, ?, ?, ?, NOW())`,
      [id, first, last, `kr9_${suffix}@example.org`, carnet],
    );
    userIds.push(id);
  };

  interface KySeed {
    year?: number;
    status?: 'DRAFT' | 'PUBLISHED';
    uom?: number;
    direction?: number;
    units?: Array<{ id: number; target?: number }>;
    target?: number | null;
    byUnit?: boolean;
    method?: string | null;
    level?: number | null;
    smt?: boolean | null;
  }

  /** A KPI-year with its KPI and contributing units, all owned by this suite. */
  const kpiYear = async (
    opts: KySeed = {},
  ): Promise<{ id: number; code: string }> => {
    const number = nextKpiNumber++;
    const code = `KPI-${String(number).padStart(3, '0')}`;
    const kpi = await dataSource.query(
      `INSERT INTO institutional_kpis (portfolio_id, number, code, created_at)
       VALUES (?, ?, ?, NOW())`,
      [portfolioId, number, code],
    );
    kpiIds.push(Number(kpi.insertId));
    const row = await dataSource.query(
      `INSERT INTO institutional_kpi_years
         (kpi_id, portfolio_id, year, indicator_element_id, statement, calculation_method,
          unit_value_id, direction_value_id, level_value_id, target_value, target_mode,
          present_to_smt, joint_reporting, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NOW())`,
      [
        Number(kpi.insertId),
        portfolioId,
        opts.year ?? YEAR,
        indicatorId,
        `KR9 statement ${code}`,
        opts.method ?? null,
        opts.uom ?? UOM_COUNT,
        opts.direction ?? DIR_INCREASE,
        opts.level ?? null,
        opts.target === undefined ? null : opts.target,
        opts.byUnit ? 'BY_UNIT' : 'ORGANIZATION',
        opts.smt === undefined ? null : opts.smt ? 1 : 0,
        opts.status ?? 'PUBLISHED',
      ],
    );
    const id = Number(row.insertId);
    kpiYearIds.push(id);
    const units = opts.units ?? [{ id: unitA }, { id: unitB }];
    for (const [index, unit] of units.entries()) {
      await dataSource.query(
        `INSERT INTO institutional_kpi_year_units (kpi_year_id, org_unit_id, unit_target, position, created_at)
         VALUES (?, ?, ?, ?, NOW())`,
        [id, unit.id, unit.target ?? null, index + 1],
      );
    }
    return { id, code };
  };

  /** A stored report, inserted by SQL: this suite proves the READ side. */
  const report = async (
    kpiYearId: number,
    orgUnitId: number,
    status: 'DRAFT' | 'SUBMITTED',
    value: number | null,
    savedAt: string,
    savedBy: number,
    description: string | null = null,
  ) => {
    await dataSource.query(
      `INSERT INTO institutional_kpi_reports
         (kpi_year_id, org_unit_id, status, value, description, row_version,
          last_saved_by, last_saved_at, last_saved_capacity,
          submitted_by, submitted_at, created_at)
       VALUES (?, ?, ?, ?, ?, 3, ?, ?, 'UNIT', ?, ?, NOW())`,
      [
        kpiYearId,
        orgUnitId,
        status,
        value,
        description,
        USER_BASE + savedBy,
        savedAt,
        status === 'SUBMITTED' ? USER_BASE + savedBy : null,
        status === 'SUBMITTED' ? savedAt : null,
      ],
    );
  };

  /** What a refused read threw: HTTP status and the envelope's `message` object. */
  const refusal = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      const http = error as HttpException;
      return {
        status: http.getStatus(),
        message: (http.getResponse() as { message: Row }).message,
      };
    }
    throw new Error('expected the read to be refused, but it succeeded');
  };

  // The fixture, by name. Set in beforeAll.
  const ky: Record<string, { id: number; code: string }> = {};

  beforeAll(async () => {
    dataSource = await createStfDataSource('kpi-reporting-read');
    sf = new StrategyFrameworkFixtures(dataSource);
    org = new OrgFixtures(dataSource, PREFIX);

    const [open] = (await dataSource.query(
      'SELECT simple_value, is_active FROM app_config WHERE `key` = ?',
      [OPEN_KEY],
    )) as Array<{ simple_value: string | null; is_active: number }>;
    openOriginal = open ?? null;

    @Global()
    @Module({
      providers: [{ provide: CurrentUserUtil, useValue: { user_id: 1 } }],
      exports: [CurrentUserUtil],
    })
    class KrReadGlobalModule {}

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
        KrReadGlobalModule,
        KpiReportingModule,
      ],
    })
      .overrideInterceptor(SetUpInterceptor)
      .useValue({ intercept: (_ctx, next) => next.handle() })
      .overrideProvider(KpiReportingYearResolver)
      .useValue({ resolve: async () => stubYear })
      .compile();
    await moduleRef.init();
    service = moduleRef.get(ReportReadService, { strict: false });

    // Portfolio A covers the stubbed reporting year and no seed portfolio does
    // (seed: 2010-2025 and 2026-2030). A three-level framework: area > dimension > indicator.
    portfolioId = await sf.portfolio('KR9');
    await dataSource.query(
      'UPDATE portfolios SET start_year = 2031, end_year = 2035 WHERE id = ?',
      [portfolioId],
    );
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
    const area = await element(await level(1, 0), null, '1');
    const dimension = await element(await level(2, 0), area, '1.1');
    indicatorId = await element(await level(3, 1), dimension, '1.1.1');

    // Org structure. A: director DA. B: director DB, delegates DD and DE.
    // C: director DC, delegate DD. DD (dual) is a member of B and C; DE is an
    // ODS editor who is also a member of B.
    const DA = await org.staff('DA', 'Dir', 'Alpha', true);
    const DB = await org.staff('DB', 'Dir', 'Beta', true);
    const DC = await org.staff('DC', 'Dir', 'Gamma', true);
    const DD = await org.staff('DD', 'Del', 'Dual', true);
    const DE = await org.staff('DE', 'Del', 'Editor', true);
    unitA = await org.unit('A', [
      {
        from: 2020,
        to: null,
        name: 'KR9 Unit A',
        acronym: 'KRA',
        directorCarnet: DA,
      },
    ]);
    unitB = await org.unit('B', [
      {
        from: 2020,
        to: null,
        name: 'KR9 Unit B',
        acronym: 'KRB',
        directorCarnet: DB,
        delegates: [DD, DE],
      },
    ]);
    unitC = await org.unit('C', [
      {
        from: 2020,
        to: null,
        name: 'KR9 Unit C',
        acronym: 'KRC',
        directorCarnet: DC,
        delegates: [DD],
      },
    ]);

    await secUser(1, DA, 'Dana', 'Alpha');
    await secUser(2, DB, 'Boris', 'Beta');
    await secUser(3, DD, 'Dora', 'Dual');
    await secUser(4, `${PREFIX}NONE`, 'Out', 'Sider');
    await secUser(5, null, 'No', 'Carnet');
    await secUser(6, null, 'Olga', 'Admin');
    await secUser(7, DE, 'Edgar', 'Editor');
    await secUser(8, null, 'Sam', 'Sys');

    // ---- KPI-years of the reporting year (YEAR). Statuses are deliberately mixed.
    // K1 Count/SUM, target 10, A, B, C: A submitted 4, B DRAFT 9, C not started.
    ky.k1 = await kpiYear({
      target: 10,
      units: [{ id: unitA }, { id: unitB }, { id: unitC }],
    });
    // K2 Percentage/AVERAGE, target 50, A, B: both submitted (40, 80) -> 60, 100%.
    ky.k2 = await kpiYear({
      uom: UOM_PERCENT,
      target: 50,
      method: 'Average of the two departments',
      level: LEVEL_STRATEGIC,
      smt: true,
    });
    // K3 is a DRAFT KPI-year that nevertheless has a submitted report (rows can pre-exist): it must stay hidden.
    ky.k3 = await kpiYear({ status: 'DRAFT', target: 5 });
    // K4 Yes/No/ALL_YES, target 1, B, C: B says Yes, C says No -> 0.
    ky.k4 = await kpiYear({
      uom: UOM_YES_NO,
      target: 1,
      units: [{ id: unitB }, { id: unitC }],
    });
    // K5 Count, targets by unit A 4 and C 3 (organization 7): A submitted 4, C DRAFT 2.
    ky.k5 = await kpiYear({
      target: 7,
      byUnit: true,
      units: [
        { id: unitA, target: 4 },
        { id: unitC, target: 3 },
      ],
    });
    // K6 Days, Decrease, target 10, A only: A submitted 20 -> target / value = 50%.
    ky.k6 = await kpiYear({
      uom: UOM_DAYS,
      direction: DIR_DECREASE,
      target: 10,
      units: [{ id: unitA }],
    });
    // K9 Count, target 5, B only: B has only a DRAFT of 7 (a draft-only KPI).
    ky.k9 = await kpiYear({ target: 5, units: [{ id: unitB }] });
    // Earlier years: 2033 has a published KPI-year, 2032 only a draft one.
    ky.k7 = await kpiYear({ year: 2033, target: 3, units: [{ id: unitA }] });
    ky.k8 = await kpiYear({
      year: 2032,
      status: 'DRAFT',
      units: [{ id: unitA }],
    });

    await report(ky.k1.id, unitA, 'SUBMITTED', 4, '2034-03-01 10:00:00', 1);
    await report(ky.k1.id, unitB, 'DRAFT', 9, '2034-03-02 10:00:00', 2, 'wip');
    await report(ky.k2.id, unitA, 'SUBMITTED', 40, '2034-03-02 11:00:00', 1);
    await report(ky.k2.id, unitB, 'SUBMITTED', 80, '2034-03-03 10:00:00', 2);
    await report(ky.k3.id, unitA, 'SUBMITTED', 99, '2034-03-04 10:00:00', 1);
    await report(ky.k4.id, unitB, 'SUBMITTED', 1, '2034-03-04 10:00:00', 2);
    await report(ky.k4.id, unitC, 'SUBMITTED', 0, '2034-03-04 11:00:00', 3);
    await report(
      ky.k5.id,
      unitA,
      'SUBMITTED',
      4,
      '2034-03-05 09:00:00',
      1,
      'Done',
    );
    await report(ky.k5.id, unitC, 'DRAFT', 2, '2034-03-06 09:00:00', 3);
    await report(ky.k6.id, unitA, 'SUBMITTED', 20, '2034-03-07 09:00:00', 1);
    await report(ky.k9.id, unitB, 'DRAFT', 7, '2034-03-10 10:00:00', 2);
    await report(ky.k7.id, unitA, 'SUBMITTED', 1, '2033-03-01 10:00:00', 1);

    await dataSource.query(
      `INSERT INTO institutional_kpi_year_settings (portfolio_id, year, reporting_deadline, created_at)
       VALUES (?, ?, 'KR9 end of March', NOW())`,
      [portfolioId, YEAR],
    );
    settingPortfolios.push(portfolioId);
  }, 120000);

  beforeEach(async () => {
    stubYear = YEAR;
    await setSwitch('true');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      if (dataSource?.isInitialized) {
        if (openOriginal) {
          await dataSource.query(
            'UPDATE app_config SET simple_value = ?, is_active = ? WHERE `key` = ?',
            [openOriginal.simple_value, openOriginal.is_active, OPEN_KEY],
          );
        }
        if (kpiYearIds.length > 0) {
          const m = kpiYearIds.map(() => '?').join(', ');
          await dataSource.query(
            `DELETE FROM institutional_kpi_report_history WHERE report_id IN
               (SELECT id FROM institutional_kpi_reports WHERE kpi_year_id IN (${m}))`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_reports WHERE kpi_year_id IN (${m})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_year_units WHERE kpi_year_id IN (${m})`,
            kpiYearIds,
          );
          await dataSource.query(
            `DELETE FROM institutional_kpi_years WHERE id IN (${m})`,
            kpiYearIds,
          );
        }
        if (kpiIds.length > 0) {
          await dataSource.query(
            `DELETE FROM institutional_kpis WHERE id IN (${kpiIds.map(() => '?').join(', ')})`,
            kpiIds,
          );
        }
        if (settingPortfolios.length > 0) {
          await dataSource.query(
            `DELETE FROM institutional_kpi_year_settings WHERE portfolio_id IN (${settingPortfolios.map(() => '?').join(', ')})`,
            settingPortfolios,
          );
        }
        if (userIds.length > 0) {
          await dataSource.query(
            `DELETE FROM sec_users WHERE sec_user_id IN (${userIds.map(() => '?').join(', ')}) AND email LIKE 'kr9\\_%'`,
            userIds,
          );
        }
        await org?.cleanup();
        await sf?.cleanup();
      }
    } finally {
      if (moduleRef) await moduleRef.close();
      if (dataSource?.isInitialized) await dataSource.destroy();
    }
  });

  const publishedCodes = () =>
    [ky.k1, ky.k2, ky.k4, ky.k5, ky.k6, ky.k9].map((k) => k.code);

  // ------------------------------------------------------------------ R0 context

  describe('R0 context (R-RPT-003, R-RPT-004 AC.2, R-RPT-019)', () => {
    it('resolves the portfolio of the reporting year and builds the year strip: Open for the reporting year, earlier years that HAVE published KPI-years Closed, the next year Not open yet', async () => {
      const context = await service.context(outsider);
      expect(context).toMatchObject({
        reportingYear: YEAR,
        open: true,
        portfolioId,
        deadline: 'KR9 end of March',
        isEditor: false,
        myUnits: [],
      });
      // 2032 holds only a Draft KPI-year, so it is NOT on the strip.
      expect(context.years).toEqual([
        { year: 2033, state: 'CLOSED' },
        { year: YEAR, state: 'OPEN' },
        { year: YEAR + 1, state: 'NOT_OPEN' },
      ]);
    });

    it('switch off: the reporting year reads Closed, the open flag is false, and a missing deadline is null', async () => {
      await setSwitch('false');
      await dataSource.query(
        'DELETE FROM institutional_kpi_year_settings WHERE portfolio_id = ?',
        [portfolioId],
      );
      try {
        const context = await service.context(outsider);
        expect(context.open).toBe(false);
        expect(context.deadline).toBeNull();
        expect(context.years.find((y) => y.year === YEAR)?.state).toBe(
          'CLOSED',
        );
        expect(context.years.find((y) => y.year === YEAR + 1)?.state).toBe(
          'NOT_OPEN',
        );
      } finally {
        await dataSource.query(
          `INSERT INTO institutional_kpi_year_settings (portfolio_id, year, reporting_deadline, created_at)
           VALUES (?, ?, 'KR9 end of March', NOW())`,
          [portfolioId, YEAR],
        );
      }
    });

    it('R-RPT-019 badge data: myUnits and isEditor per persona', async () => {
      expect((await service.context(dirA)).myUnits).toEqual([
        { id: unitA, acronym: 'KRA', name: 'KR9 Unit A' },
      ]);
      expect((await service.context(dual)).myUnits.map((u) => u.id)).toEqual([
        unitB,
        unitC,
      ]);
      expect((await service.context(noCarnet)).myUnits).toEqual([]);
      const admin = await service.context(odsAdmin);
      expect(admin).toMatchObject({ isEditor: true, myUnits: [] });
      expect((await service.context(sysAdmin)).isEditor).toBe(true);
      // An editor who is also a member keeps the units AND the editor flag.
      expect(await service.context(odsDelegate)).toMatchObject({
        isEditor: true,
        myUnits: [{ id: unitB }],
      });
    });

    it('A-11: reporting year unset is 409; no portfolio is 409 "No portfolio covers <Y>."; several are 409 naming them', async () => {
      stubYear = null;
      expect(await refusal(service.context(dirA))).toMatchObject({
        status: 409,
        message: { description: 'The KPI reporting year is not set.' },
      });

      stubYear = 2040;
      expect(await refusal(service.context(dirA))).toMatchObject({
        status: 409,
        message: { description: 'No portfolio covers 2040.' },
      });
      // R1 and R6 resolve the portfolio the same way (B-20).
      expect(await refusal(service.home(dirA, YEAR))).toMatchObject({
        status: 409,
        message: { description: 'No portfolio covers 2040.' },
      });
      expect(await refusal(service.dashboardRead(YEAR))).toMatchObject({
        status: 409,
        message: { description: 'No portfolio covers 2040.' },
      });

      stubYear = YEAR;
      const second = await sf.portfolio('KR9B');
      await dataSource.query(
        'UPDATE portfolios SET start_year = 2033, end_year = 2036 WHERE id = ?',
        [second],
      );
      try {
        const refused = await refusal(service.context(dirA));
        expect(refused.status).toBe(409);
        expect(refused.message.description).toMatch(
          /^More than one portfolio covers 2034: /,
        );
        expect(refused.message.description).toContain(`(id ${portfolioId})`);
        expect(refused.message.description).toContain(`(id ${second})`);
        expect(refused.message.portfolioIds).toEqual([portfolioId, second]);
        expect(await refusal(service.dashboardRead(YEAR))).toMatchObject({
          status: 409,
        });
      } finally {
        await dataSource.query(
          'UPDATE portfolios SET start_year = 2090, end_year = 2090 WHERE id = ?',
          [second],
        );
      }
    });

    it('an inactive portfolio that contains the year is not a candidate', async () => {
      const inactive = await sf.portfolio('KR9I');
      await dataSource.query(
        'UPDATE portfolios SET start_year = 2033, end_year = 2036, is_active = 0 WHERE id = ?',
        [inactive],
      );
      try {
        expect((await service.context(dirA)).portfolioId).toBe(portfolioId);
      } finally {
        await dataSource.query(
          'UPDATE portfolios SET start_year = 2090, end_year = 2090 WHERE id = ?',
          [inactive],
        );
      }
    });
  });

  // ------------------------------------------------------------------ R1 home

  describe('R1 home (R-RPT-003, R-RPT-012)', () => {
    it('lists ONLY the Published KPI-years of the year (Draft hidden) in KPI order, one chip per contributing unit, with mixed statuses', async () => {
      const home = await service.home(odsAdmin, YEAR);
      expect(home.rows.map((r) => r.code)).toEqual(publishedCodes());
      expect(home.rows.map((r) => r.code)).not.toContain(ky.k3.code);

      const chips = (code: string) =>
        home.rows
          .find((r) => r.code === code)!
          .units.map((u) => `${u.acronym}:${u.status}`);
      expect(chips(ky.k1.code)).toEqual([
        'KRA:SUBMITTED',
        'KRB:DRAFT',
        'KRC:NOT_STARTED',
      ]);
      expect(chips(ky.k5.code)).toEqual(['KRA:SUBMITTED', 'KRC:DRAFT']);
      expect(chips(ky.k2.code)).toEqual(['KRA:SUBMITTED', 'KRB:SUBMITTED']);
      expect(home.deadline).toBe('KR9 end of March');
      expect(home.selectedUnitId).toBeNull();
      // Placement data for the table and the area/dimension filters.
      expect(home.rows[0]).toMatchObject({
        area: { code: '1' },
        dimension: { code: '1.1' },
        indicator: { code: '1.1.1' },
        unitOfMeasure: { label: 'Count' },
        targetValue: 10,
        unitStatus: null,
      });
    });

    it('status filter data: the rows that carry BOTH a Draft and a Submitted unit exist, so "any unit has the status" can differ from "every unit has it"', async () => {
      const home = await service.home(odsAdmin, YEAR);
      const any = (status: string) =>
        home.rows
          .filter((r) => r.units.some((u) => u.status === status))
          .map((r) => r.code);
      const every = (status: string) =>
        home.rows
          .filter((r) => r.units.every((u) => u.status === status))
          .map((r) => r.code);
      expect(any('DRAFT')).toEqual([ky.k1.code, ky.k5.code, ky.k9.code]);
      expect(every('DRAFT')).toEqual([ky.k9.code]);
      expect(any('SUBMITTED')).toEqual([
        ky.k1.code,
        ky.k2.code,
        ky.k4.code,
        ky.k5.code,
        ky.k6.code,
      ]);
      expect(every('SUBMITTED')).toEqual([ky.k2.code, ky.k4.code, ky.k6.code]);
      expect(any('NOT_STARTED')).toEqual([ky.k1.code]);
    });

    it('tiles, all departments: units fully reported, KPIs fully reported, KPIs reaching target from SUBMITTED values only', async () => {
      const { tiles } = await service.home(odsAdmin, YEAR);
      expect(tiles).toEqual({
        mode: 'ALL',
        // A (k1,k2,k5,k6) all submitted; B has drafts; C has none/draft.
        departmentsFullyReported: { done: 1, total: 3 },
        // k2, k4, k6 are Complete.
        kpisFullyReported: { done: 3, total: 6 },
        // Only k2 (60 vs 50 -> 100%). k1 (13 with its draft) and k9 (7 with its draft) would reach their target if drafts counted.
        kpisReachingTarget: { done: 1, total: 6 },
      });
    });

    it("tiles, one unit (B): counts and last update of that unit; the rows are only B's KPI-years", async () => {
      const home = await service.home(dirB, YEAR, unitB);
      expect(home.selectedUnitId).toBe(unitB);
      expect(home.rows.map((r) => r.code)).toEqual([
        ky.k1.code,
        ky.k2.code,
        ky.k4.code,
        ky.k9.code,
      ]);
      expect(home.rows.map((r) => r.unitStatus)).toEqual([
        'DRAFT',
        'SUBMITTED',
        'SUBMITTED',
        'DRAFT',
      ]);
      expect(home.tiles).toEqual({
        mode: 'UNIT',
        unitId: unitB,
        submitted: 2,
        total: 4,
        draft: 2,
        notStarted: 0,
        left: 2,
        lastUpdate: {
          at: new Date(2034, 2, 10, 10, 0, 0).toISOString(),
          kpiYearId: ky.k9.id,
          kpiCode: ky.k9.code,
          by: 'Boris Beta',
        },
      });
    });

    it('tiles, one unit (C): Not started is counted apart from Draft', async () => {
      const home = await service.home(odsAdmin, YEAR, unitC);
      expect(home.rows.map((r) => r.code)).toEqual([
        ky.k1.code,
        ky.k4.code,
        ky.k5.code,
      ]);
      expect(home.tiles).toMatchObject({
        mode: 'UNIT',
        submitted: 1,
        total: 3,
        draft: 1,
        notStarted: 1,
        left: 2,
      });
    });

    it('a unit with no KPI-year gets empty tiles and no rows, not an error', async () => {
      const home = await service.home(odsAdmin, YEAR, 999999999);
      expect(home.rows).toEqual([]);
      expect(home.tiles).toMatchObject({
        mode: 'UNIT',
        total: 0,
        submitted: 0,
        left: 0,
        lastUpdate: null,
      });
    });

    it('selector: contributing units only, "my department" first, then structure order; default unit per persona', async () => {
      const as = async (u: RequestUser) => {
        const home = await service.home(u, YEAR);
        return {
          ids: home.units.map((x) => x.id),
          mine: home.units.filter((x) => x.isMine).map((x) => x.id),
          defaultUnitId: home.defaultUnitId,
        };
      };
      // Unit member: own unit first, default = own unit.
      expect(await as(dirB)).toEqual({
        ids: [unitB, unitA, unitC],
        mine: [unitB],
        defaultUnitId: unitB,
      });
      // Member of two units: both first (structure order), default = the first.
      expect(await as(dual)).toEqual({
        ids: [unitB, unitC, unitA],
        mine: [unitB, unitC],
        defaultUnitId: unitB,
      });
      // ODS editor with no unit, ODS editor WITH a unit, and no editable unit: All.
      expect(await as(odsAdmin)).toEqual({
        ids: [unitA, unitB, unitC],
        mine: [],
        defaultUnitId: null,
      });
      expect((await as(odsDelegate)).defaultUnitId).toBeNull();
      expect((await as(odsDelegate)).mine).toEqual([unitB]);
      expect((await as(outsider)).defaultUnitId).toBeNull();
      expect((await as(noCarnet)).defaultUnitId).toBeNull();

      // Marking travels on the row chips too (the user's own chip is outlined).
      const home = await service.home(dirA, YEAR);
      expect(
        home.rows[0].units.filter((u) => u.isMine).map((u) => u.id),
      ).toEqual([unitA]);
      expect(home.units.find((u) => u.id === unitA)).toEqual({
        id: unitA,
        acronym: 'KRA',
        name: 'KR9 Unit A',
        isMine: true,
      });
    });

    it('row numbers: the calculator output for each KPI (draft-only KPI has no value; Decrease uses target / value; the Yes/No KPI is ALL_YES)', async () => {
      const home = await service.home(odsAdmin, YEAR);
      const row = (k: { code: string }) =>
        home.rows.find((r) => r.code === k.code)!;
      expect(row(ky.k1)).toMatchObject({
        value: 4,
        methodLine: 'Sum of submitted',
        percentOfTarget: 40,
        reachingTarget: false,
        partial: true,
        completenessChip: 'Partial · 1 of 3 submitted',
        draft: 1,
        notStarted: 1,
      });
      expect(row(ky.k2)).toMatchObject({
        value: 60,
        methodLine: 'Average of submitted',
        percentOfTarget: 100,
        reachingTarget: true,
        partial: false,
        completenessChip: 'Complete · 2 of 2',
      });
      expect(row(ky.k4)).toMatchObject({
        value: 0,
        methodLine: 'Yes only if all submitted say Yes',
        percentOfTarget: 0,
      });
      expect(row(ky.k5)).toMatchObject({
        value: 4,
        percentOfTarget: 57,
        completenessChip: 'Partial · 1 of 2 submitted',
      });
      expect(row(ky.k6)).toMatchObject({
        value: 20,
        methodLine: 'Value submitted',
        percentOfTarget: 50,
      });
      expect(row(ky.k9)).toMatchObject({
        value: null,
        methodLine: 'Nothing submitted yet',
        percentOfTarget: null,
        reachingTarget: false,
        targetSet: true,
        draft: 1,
      });
    });

    it('an earlier year opens with its own rows; an empty year in range is empty (not an error); out of the portfolio range is a 400', async () => {
      const earlier = await service.home(dirA, 2033);
      expect(earlier.rows.map((r) => r.code)).toEqual([ky.k7.code]);
      expect(earlier.deadline).toBeNull();

      const empty = await service.home(dirA, 2032); // only a Draft KPI-year there
      expect(empty.rows).toEqual([]);
      expect(empty.units).toEqual([]);
      expect(empty.tiles).toEqual({
        mode: 'ALL',
        departmentsFullyReported: { done: 0, total: 0 },
        kpisFullyReported: { done: 0, total: 0 },
        kpisReachingTarget: { done: 0, total: 0 },
      });

      expect(await refusal(service.home(dirA, 2030))).toMatchObject({
        status: 400,
      });
      expect(await refusal(service.home(dirA, 2034.5))).toMatchObject({
        status: 400,
      });
    });

    it('KZ-017: the SQL of the home read, as sent. The reports query names ONLY the published KPI-years and is issued once whatever the row count', async () => {
      const sent: Array<{ sql: string; params: unknown[] }> = [];
      const original = dataSource.query.bind(dataSource);
      jest
        .spyOn(dataSource, 'query')
        .mockImplementation((sql: string, params?: any[]) => {
          sent.push({ sql, params: params ?? [] });
          return original(sql, params);
        });
      await service.home(dirA, YEAR);

      const reportQueries = sent.filter((q) => q.sql.includes('saved_by_name'));
      expect(reportQueries).toHaveLength(1);
      const sql = reportQueries[0].sql.replace(/\s+/g, ' ').trim();
      console.log(`[T-09] home reports query as sent:\n${sql}`);
      console.log(
        `[T-09] home reports query params: ${JSON.stringify(reportQueries[0].params)}`,
      );
      expect(sql).toContain('FROM institutional_kpi_reports r');
      expect(sql).toContain('LEFT JOIN sec_users u');
      expect(sql).toContain('WHERE r.kpi_year_id IN (?, ?, ?, ?, ?, ?)');
      const publishedIds = [ky.k1, ky.k2, ky.k4, ky.k5, ky.k6, ky.k9]
        .map((k) => k.id)
        .sort((a, b) => a - b);
      expect(
        [...(reportQueries[0].params as number[])].sort((a, b) => a - b),
      ).toEqual(publishedIds);
      expect(reportQueries[0].params).not.toContain(ky.k3.id);
    });
  });

  // ------------------------------------------------------------------ R2 page

  describe('R2 KPI page (R-RPT-013, 014, 015)', () => {
    it('a Draft KPI-year is a 404, as an unknown id; a Published KPI-year of an earlier year opens', async () => {
      expect(await refusal(service.page(odsAdmin, ky.k3.id))).toMatchObject({
        status: 404,
      });
      expect(await refusal(service.page(odsAdmin, 999999999))).toMatchObject({
        status: 404,
      });
      const earlier = await service.page(odsAdmin, ky.k7.id);
      expect(earlier.year).toBe(2033);
      // Writes are refused for every user on an earlier year (R-RPT-003), so nobody can edit.
      expect(earlier.reports.map((r) => r.canEdit)).toEqual([false]);
    });

    it("header and cards: placement, fallbacks, target card and the calculator's progress card", async () => {
      const page = await service.page(outsider, ky.k1.id);
      expect(page).toMatchObject({
        code: ky.k1.code,
        year: YEAR,
        portfolioId,
        area: { code: '1' },
        dimension: { code: '1.1' },
        indicator: { code: '1.1.1' },
        calculationMethod: null,
        owners: [],
        custodians: [],
        contributingUnits: 3,
        targetMode: 'ORGANIZATION',
        unitOfMeasure: { label: 'Count', metadata: { aggregation: 'SUM' } },
        direction: { label: 'Increase', lowerIsBetter: false },
      });
      expect(page.cards.target).toEqual({ value: 10, byUnit: null });
      expect(page.cards.progress).toMatchObject({
        value: 4,
        percentOfTarget: 40,
        submitted: 1,
        total: 3,
        draft: 1,
        notStarted: 1,
        completenessChip: 'Partial · 1 of 3 submitted',
      });
      const withMethod = await service.page(outsider, ky.k2.id);
      expect(withMethod.calculationMethod).toBe(
        'Average of the two departments',
      );
    });

    it('every contributing unit gets a report entry: Not started has no version, Draft/Submitted show their stored data, last saver by name', async () => {
      const page = await service.page(outsider, ky.k1.id);
      expect(page.reports.map((r) => r.acronym)).toEqual(['KRA', 'KRB', 'KRC']);
      const [a, b, c] = page.reports;
      expect(a).toMatchObject({
        status: 'SUBMITTED',
        value: 4,
        rowVersion: 3,
        lastSavedBy: 'Dana Alpha',
        lastSavedCapacity: 'UNIT',
        unitTarget: null,
        progress: null,
      });
      expect(a.submittedAt).toBe(new Date(2034, 2, 1, 10, 0, 0).toISOString());
      // D-9: a Draft of another department is readable by anyone, value and text included.
      expect(b).toMatchObject({
        status: 'DRAFT',
        value: 9,
        description: 'wip',
        submittedAt: null,
      });
      expect(c).toMatchObject({
        status: 'NOT_STARTED',
        value: null,
        description: null,
        rowVersion: null,
        lastSavedAt: null,
        lastSavedBy: null,
      });
    });

    it('By unit mode: unit targets, the organization target note, and unit progress from SUBMITTED values only', async () => {
      const page = await service.page(dirA, ky.k5.id);
      expect(page.cards.target).toMatchObject({
        value: 7,
        byUnit: [
          { id: unitA, acronym: 'KRA', unitTarget: 4 },
          { id: unitC, acronym: 'KRC', unitTarget: 3 },
        ],
      });
      expect(page.cards.progress).toMatchObject({
        value: 4,
        percentOfTarget: 57,
      });
      const [a, c] = page.reports;
      expect(a).toMatchObject({
        unitTarget: 4,
        progress: { value: 4, percent: 100 },
      });
      // C's Draft of 2 is NOT progress: drafts never count.
      expect(c).toMatchObject({
        status: 'DRAFT',
        value: 2,
        unitTarget: 3,
        progress: { value: null, percent: null },
      });
      // Organization mode never carries the unit-target line.
      const org = await service.page(dirA, ky.k1.id);
      expect(org.reports.every((r) => r.unitTarget === null)).toBe(true);
      expect(org.reports.every((r) => r.progress === null)).toBe(true);
    });

    it('canEdit and the selected unit per persona', async () => {
      const edit = (page: {
        reports: Array<{ acronym: string | null; canEdit: boolean }>;
      }) => page.reports.filter((r) => r.canEdit).map((r) => r.acronym);

      const asA = await service.page(dirA, ky.k1.id);
      expect(edit(asA)).toEqual(['KRA']);
      expect(asA.selectedUnit).toEqual({
        id: unitA,
        acronym: 'KRA',
        name: 'KR9 Unit A',
        contributes: true,
      });
      expect(asA.reports.filter((r) => r.isMine).map((r) => r.acronym)).toEqual(
        ['KRA'],
      );

      // Two units: both editable, the first one is the form.
      const asDual = await service.page(dual, ky.k1.id);
      expect(edit(asDual)).toEqual(['KRB', 'KRC']);
      expect(asDual.selectedUnit?.id).toBe(unitB);

      // ODS Admin and System Admin: every unit; no unit of their own, so nothing selected by default.
      for (const admin of [odsAdmin, sysAdmin]) {
        const page = await service.page(admin, ky.k1.id);
        expect(edit(page)).toEqual(['KRA', 'KRB', 'KRC']);
        expect(page.selectedUnit).toBeNull();
      }
      // The admin picks a unit.
      expect(
        (await service.page(odsAdmin, ky.k1.id, unitC)).selectedUnit,
      ).toMatchObject({ id: unitC, contributes: true });

      // A member of a unit that does not contribute (A, on K4) edits nothing; reads everything.
      const nonContributing = await service.page(dirA, ky.k4.id);
      expect(edit(nonContributing)).toEqual([]);
      expect(nonContributing.selectedUnit).toBeNull();
      expect(nonContributing.reports).toHaveLength(2);

      // No unit, no carnet: nothing editable, nothing selected.
      for (const nobody of [outsider, noCarnet]) {
        const page = await service.page(nobody, ky.k1.id);
        expect(edit(page)).toEqual([]);
        expect(page.selectedUnit).toBeNull();
      }
    });

    it('a picked unit that does not contribute is returned with contributes=false (R-RPT-014); an unknown unit is a 404', async () => {
      const page = await service.page(dirA, ky.k4.id, unitA);
      expect(page.selectedUnit).toEqual({
        id: unitA,
        acronym: 'KRA',
        name: 'KR9 Unit A',
        contributes: false,
      });
      expect(page.reports.map((r) => r.id)).toEqual([unitB, unitC]);
      expect(
        await refusal(service.page(dirA, ky.k4.id, 999999999)),
      ).toMatchObject({ status: 404 });
    });

    it('canEdit follows the reporting year: with no reporting year nobody can edit', async () => {
      stubYear = null;
      const page = await service.page(odsAdmin, ky.k1.id);
      expect(page.reports.every((r) => !r.canEdit)).toBe(true);
    });

    it('R-RPT-004 AC.2: every persona reads, including a user with no carnet and no unit', async () => {
      for (const reader of [outsider, noCarnet, dirA, odsAdmin]) {
        await expect(service.page(reader, ky.k2.id)).resolves.toMatchObject({
          code: ky.k2.code,
        });
        await expect(service.home(reader, YEAR)).resolves.toMatchObject({
          year: YEAR,
        });
        await expect(service.context(reader)).resolves.toMatchObject({
          reportingYear: YEAR,
        });
      }
    });
  });

  // ------------------------------------------------------------------ R6 dashboard

  describe('R6 dashboard read (R-RPT-018, R-RPT-010 AC.3)', () => {
    it('returns the published KPI-years only (Draft hidden) with the KPI setup fields', async () => {
      const read = await service.dashboardRead(YEAR);
      expect(read.map((k) => k.code)).toEqual(publishedCodes());
      expect(read.map((k) => k.code)).not.toContain(ky.k3.code);
      const k2 = read.find((k) => k.code === ky.k2.code)!;
      expect(k2).toMatchObject({
        year: YEAR,
        portfolioId,
        area: { code: '1' },
        dimension: { code: '1.1' },
        indicator: { code: '1.1.1' },
        objective: null,
        level: { code: 'KLV-01', label: 'Strategic' },
        presentToSmt: true,
        direction: { code: 'DIR-01', label: 'Increase', lowerIsBetter: false },
        unitOfMeasure: {
          code: 'UOM-01',
          label: 'Percentage (%)',
          aggregation: 'AVERAGE',
        },
        targetMode: 'ORGANIZATION',
        targetValue: 50,
        value: 60,
        percentOfTarget: 100,
        methodLine: 'Average of submitted',
      });
      expect(read.find((k) => k.code === ky.k6.code)?.direction).toMatchObject({
        code: 'DIR-02',
        lowerIsBetter: true,
      });
    });

    it('AC.3: for EVERY published KPI-year the dashboard numbers equal the page numbers (and are the seeded literals for the AVERAGE one)', async () => {
      const read = await service.dashboardRead(YEAR);
      expect(read).toHaveLength(6);
      for (const kpi of read) {
        const page = await service.page(odsAdmin, kpi.kpiYearId);
        const { progress } = page.cards;
        expect({
          value: kpi.value,
          methodLine: kpi.methodLine,
          percentOfTarget: kpi.percentOfTarget,
          targetSet: kpi.targetSet,
          reachingTarget: kpi.reachingTarget,
          submitted: kpi.submitted,
          total: kpi.total,
          partial: kpi.partial,
          completenessChip: kpi.completenessChip,
          draft: kpi.draft,
          notStarted: kpi.notStarted,
        }).toEqual(progress);
      }
      // Independent literal: an AVERAGE KPI. A sum (120) would differ from the page.
      expect(read.find((k) => k.code === ky.k2.code)?.value).toBe(60);
      // And the home row of the same KPI says the same.
      const home = await service.home(odsAdmin, YEAR);
      expect(home.rows.find((r) => r.code === ky.k2.code)?.value).toBe(60);
    });

    it('per-unit values, statuses, unit targets and unit progress (By unit mode only)', async () => {
      const read = await service.dashboardRead(YEAR);
      const k5 = read.find((k) => k.code === ky.k5.code)!;
      expect(k5.units).toEqual([
        {
          id: unitA,
          acronym: 'KRA',
          name: 'KR9 Unit A',
          status: 'SUBMITTED',
          value: 4,
          unitTarget: 4,
          progressPercent: 100,
        },
        {
          id: unitC,
          acronym: 'KRC',
          name: 'KR9 Unit C',
          status: 'DRAFT',
          // The stored Draft value (2) must NOT reach the dashboard read.
          value: null,
          unitTarget: 3,
          progressPercent: null,
        },
      ]);
      // Whole read: a value appears only on a SUBMITTED unit.
      for (const kpi of read) {
        for (const unit of kpi.units) {
          if (unit.status !== 'SUBMITTED') expect(unit.value).toBeNull();
        }
      }
      expect(
        read.find((k) => k.code === ky.k1.code)?.units.map((u) => u.value),
      ).toEqual([4, null, null]);
      const k1 = read.find((k) => k.code === ky.k1.code)!;
      expect(
        k1.units.map((u) => [u.acronym, u.status, u.progressPercent]),
      ).toEqual([
        ['KRA', 'SUBMITTED', null],
        ['KRB', 'DRAFT', null],
        ['KRC', 'NOT_STARTED', null],
      ]);
    });

    it('a year with no published KPI-years is [] (a Draft-only year, and an in-range year with nothing)', async () => {
      expect(await service.dashboardRead(2032)).toEqual([]);
      expect(await service.dashboardRead(2031)).toEqual([]);
      expect((await service.dashboardRead(2033)).map((k) => k.code)).toEqual([
        ky.k7.code,
      ]);
    });
  });
});
